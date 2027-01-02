import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const directory = new URL('../../app/src/main/java/com/ai/assistance/operit/core/tools/javascript/', import.meta.url);
function script(name) {
    const source = readFileSync(new URL(`${name}.kt`, directory), 'utf8');
    return source.split('"""')[1];
}

function harness() {
    let methods;
    const intermediate = [];
    const runtime = {
        NativeInterface: {
            composeWebViewControllerCommand(raw) {
                methods = JSON.parse(raw).payload.object;
                return '{"success":true}';
            },
        },
        sendIntermediateResult: value => intermediate.push(value),
        exports: {
            Screen(ctx) {
                const [title, setTitle] = ctx.useState('title', 'old');
                ctx.createWebViewController('editor').addJavascriptInterface('Editor', {
                    save: (...args) => args,
                    async fail() {
                        setTitle('partial');
                        await Promise.resolve();
                        throw new Error('save failed');
                    },
                });
                return ctx.h('Text', { title, onClick: (...args) => args });
            },
        },
    };
    runInNewContext(script('JsComposeDslBridge') + script('JsComposeDslRuntimeScript').replace('$script', ''), runtime);
    const { tree } = runtime.__operit_render_compose_dsl({});
    const dispatch = runtime.__operit_dispatch_compose_dsl_action;
    return {
        intermediate,
        pageCall: (name, ...args) => dispatch({
            __action_id: methods[name].__actionId,
            __action_payload: JSON.parse(JSON.stringify(args)), __webview_interface_call: true,
        }),
        click: payload => dispatch({ __action_id: tree.props.onClick.__actionId, __action_payload: payload }),
    };
}

test('WebView methods receive positional arguments, including a single array or object', async () => {
    const { pageCall } = harness();
    const memo = { id: 'memo_1', content: '正文, 含逗号\n和 <b>HTML</b>' };
    for (const args of [[], ['旧标题', '新标题', memo.content], [memo], [JSON.stringify(memo)], [[1, 2]]]) {
        const result = await pageCall('save', ...args);
        assert.deepEqual(result.actionResult, args);
        assert.equal(result.tree.props.title, 'old');
    }
});

test('a rejected WebView save does not publish a partial render', async () => {
    const { pageCall, intermediate } = harness();
    await assert.rejects(pageCall('fail'), /save failed/);
    assert.deepEqual(intermediate, []);
});

test('ordinary Compose actions still receive one payload', async () => {
    const { click } = harness();
    assert.deepEqual((await click([1, 2])).actionResult, [[1, 2]]);
    assert.deepEqual((await click({ __composeTextFieldPayload: true, value: 'text' })).actionResult, ['text']);
});
