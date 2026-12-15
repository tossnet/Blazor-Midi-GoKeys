import { downloadBlob } from '../Panels/SettingsPanel.razor.js';
export { openFilePicker } from '../Panels/SettingsPanel.razor.js';
export function downloadMidi(fileName, file) {
    downloadBlob(fileName, new Blob([file], { type: 'audio/midi' }));
}
export function scrollToCurrent(content) {
    const item = content.querySelector('.current');
    if (!item)
        return;
    const { top, bottom } = item.getBoundingClientRect();
    const view = content.getBoundingClientRect();
    if (top < view.top)
        content.scrollTop += top - view.top;
    else if (bottom > view.bottom)
        content.scrollTop += bottom - view.bottom;
}
