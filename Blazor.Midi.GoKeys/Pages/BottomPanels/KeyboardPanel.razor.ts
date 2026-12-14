// First white key displayed. Kept here: the panel is removed when the tone lists are displayed
let position = 14; // Middle C

export function initKeyboard(keys: HTMLElement, scrollBar: HTMLInputElement) {
    // The panel was closed while this module was loading
    if (!keys?.isConnected)
        return;

    const getKeyWidth = () => keys.querySelector('.white').getBoundingClientRect().width;

    const updateScrollBar = () => {
        const max = keys.scrollWidth - keys.clientWidth;
        scrollBar.hidden = max <= 1;
        scrollBar.max = String(max);
        scrollBar.value = String(keys.scrollLeft);
        // The thumb shows the visible part of the piano
        scrollBar.style.setProperty('--thumb-width', `${scrollBar.clientWidth * keys.clientWidth / keys.scrollWidth}px`);
    };

    scrollBar.addEventListener('input', () => {
        keys.scrollLeft = scrollBar.valueAsNumber;
        position = keys.scrollLeft / getKeyWidth();
    });

    // Scrolled with the wheel or the touchpad
    keys.addEventListener('wheel', () => requestAnimationFrame(() => position = keys.scrollLeft / getKeyWidth()));
    keys.addEventListener('scroll', () => {
        if (Math.abs(scrollBar.valueAsNumber - keys.scrollLeft) > 1)
            scrollBar.value = String(keys.scrollLeft);
    });

    // Also called when the observation starts
    new ResizeObserver(() => {
        keys.scrollLeft = position * getKeyWidth();
        updateScrollBar();
    }).observe(keys);
}
