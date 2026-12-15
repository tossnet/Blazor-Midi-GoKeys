let position = 14;
export function initKeyboard(keys, scrollBar) {
    if (!keys?.isConnected)
        return;
    const getKeyWidth = () => keys.querySelector('.white').getBoundingClientRect().width;
    const updateScrollBar = () => {
        const max = keys.scrollWidth - keys.clientWidth;
        scrollBar.hidden = max <= 1;
        scrollBar.max = String(max);
        scrollBar.value = String(keys.scrollLeft);
        scrollBar.style.setProperty('--thumb-width', `${scrollBar.clientWidth * keys.clientWidth / keys.scrollWidth}px`);
    };
    scrollBar.addEventListener('input', () => {
        keys.scrollLeft = scrollBar.valueAsNumber;
        position = keys.scrollLeft / getKeyWidth();
    });
    keys.addEventListener('wheel', () => requestAnimationFrame(() => position = keys.scrollLeft / getKeyWidth()));
    keys.addEventListener('scroll', () => {
        if (Math.abs(scrollBar.valueAsNumber - keys.scrollLeft) > 1)
            scrollBar.value = String(keys.scrollLeft);
    });
    new ResizeObserver(() => {
        keys.scrollLeft = position * getKeyWidth();
        updateScrollBar();
    }).observe(keys);
}
