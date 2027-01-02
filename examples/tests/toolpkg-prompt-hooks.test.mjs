import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const directory = new URL('../../app/src/main/java/com/ai/assistance/operit/core/tools/javascript/', import.meta.url);
function script(file, name) {
    const source = readFileSync(new URL(`${file}.kt`, directory), 'utf8');
    const start = source.indexOf(`fun ${name}(`);
    assert.ok(start >= 0, name);
    return source.slice(start).split('"""')[1];
}

const prelude = script('JsExecutionScriptBuilder', 'buildExecutionPreludeSource');
const runtime = script('JsExecutionScriptBuilder', 'buildExecutionRuntimeBridgeScript')
    .replaceAll('$TOOLPKG_EXECUTION_ENTRY_FUNCTION', '__operitExecuteScriptFunction')
    .replace('$preludeSource', () => JSON.stringify(prelude));

// Registration and hook execution use separate engines. Only the first has an active capture.
function execute(main, functionName, eventName, capture) {
    let result;
    let error;
    function register(raw) {
        if (!capture) throw new Error('toolpkg registration session is not active');
        capture.push(JSON.parse(raw));
    }
    const context = createContext({
        NativeInterface: {
            registerToolPkgPromptFinalizeHook: register,
            registerToolPkgSystemPromptComposeHook: register,
            setCallResult: (_, raw) => { result = raw; },
            setCallError: (_, raw) => { error = JSON.parse(raw).message; },
        },
    });
    context.window = context;
    for (const source of [
        script('JsInitRuntimeScriptBuilder', 'buildRuntimeExposeScript'),
        script('JsInitRuntimeScriptBuilder', 'buildRuntimeCallRegistryScript'),
        script('JsToolPkgApiRuntime', 'buildToolPkgApiRuntimeScript'),
        runtime,
        script('JsToolPkgRegistration', 'buildToolPkgRegistrationBridgeScript'),
    ]) runInContext(source, context);

    const params = { toolPkgId: 'external.demo', __operit_script_screen: 'main.js', eventName };
    if (capture) params.__operit_registration_mode = true;
    if (eventName) params.__operit_toolpkg_main_hook = true;
    context.__operitExecuteScriptFunction('call', params, main, functionName, null, null, { apiVersion: '1.0.0' });
    if (error) throw new Error(error);
    return JSON.parse(result);
}

const main = `
    exports.onFinalize = input => ({ processedInput: input.eventName });
    exports.onCompose = input => ({ systemPrompt: input.eventName });
    ToolPkg.registerPromptFinalizeHook({ id: 'final', function: exports.onFinalize });
    exports.registerToolPkg = function () {
        ToolPkg.registerSystemPromptComposeHook({ id: 'compose', function: exports.onCompose });
        return true;
    };
`;

test('a top-level Prompt Hook declaration does not abort callbacks in a fresh engine', () => {
    const capture = [];
    execute(main, 'registerToolPkg', undefined, capture);
    assert.deepEqual(capture, [
        { id: 'final', function: 'onFinalize' },
        { id: 'compose', function: 'onCompose' },
    ]);
    assert.deepEqual(execute(main, capture[0].function, 'before_finalize_prompt'), {
        processedInput: 'before_finalize_prompt',
    });
    assert.deepEqual(execute(main, capture[1].function, 'after_compose_system_prompt'), {
        systemPrompt: 'after_compose_system_prompt',
    });
});

test('export validation and the closed registration session still reject invalid calls', () => {
    const invalid = `exports.registerToolPkg = function () {
        ToolPkg.registerPromptFinalizeHook({ id: 'invalid', function: () => {} });
    };`;
    assert.throws(() => execute(invalid, 'registerToolPkg', undefined, []), /must be exported/);
    assert.throws(() => execute(main, 'onFinalize'), /session is not active/);
    const dynamic = main + `exports.onFinalize = exports.registerToolPkg;`;
    assert.throws(() => execute(dynamic, 'onFinalize', 'before_send_to_model'), /session is not active/);
});
