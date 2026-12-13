const gridKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Delete', 'Backspace'];

// The keys handled by TrackerPanel.razor.cs must not also scroll the grid. Tab still leaves it
export function preventGridScroll(grid: HTMLElement) {
    grid.addEventListener('keydown', event => {
        if (gridKeys.includes(event.key))
            event.preventDefault();
    });
}
