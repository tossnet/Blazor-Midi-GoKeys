import { downloadBlob } from './SettingsPanel.razor.js';

const gridKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Delete', 'Backspace'];

// The keys handled by TrackerPanel.razor.cs must not also scroll the grid. Tab still leaves it
export function preventGridScroll(grid: HTMLElement) {
    grid.addEventListener('keydown', event => {
        if (gridKeys.includes(event.key))
            event.preventDefault();
    });
}

export function downloadMidi(fileName: string, file: Uint8Array<ArrayBuffer>) {
    downloadBlob(fileName, new Blob([file], { type: 'audio/midi' }));
}
