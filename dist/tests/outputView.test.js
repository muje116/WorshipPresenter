"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = require("@testing-library/react");
const OutputView_1 = require("../src/renderer/app/components/OutputView");
const store_1 = require("../src/renderer/app/store");
const mockOutputState = (state) => {
    ;
    global.window = Object.assign(window, {
        worship: {
            outputs: {
                onOutputState: (cb) => cb({ outputId: 1, state }),
                setState: () => { }
            }
        }
    });
};
describe('OutputView layers', () => {
    test('renders lower thirds layer when enabled with published text', async () => {
        store_1.useStore.setState({ looks: { 1: { background: '#222222', template: 'default', layers: ['slide_content', 'lower_thirds'] } } });
        mockOutputState({ slideTitle: 'Hello', mode: undefined, lowerThirdText: 'Jane Doe · Pastor' });
        (0, react_1.render)((0, jsx_runtime_1.jsx)(OutputView_1.OutputView, { outId: 1 }));
        expect(await react_1.screen.findByText('Jane Doe · Pastor')).toBeTruthy();
    });
    test('hides lower thirds when the layer is disabled in the output Look', async () => {
        store_1.useStore.setState({ looks: { 1: { background: '#222222', template: 'default', layers: ['slide_content'] } } });
        mockOutputState({ slideTitle: 'Hello', mode: undefined, lowerThirdText: 'Jane Doe · Pastor' });
        (0, react_1.render)((0, jsx_runtime_1.jsx)(OutputView_1.OutputView, { outId: 1 }));
        expect(react_1.screen.queryByText('Jane Doe · Pastor')).toBeNull();
        expect(await react_1.screen.findByText('Hello')).toBeTruthy();
    });
});
