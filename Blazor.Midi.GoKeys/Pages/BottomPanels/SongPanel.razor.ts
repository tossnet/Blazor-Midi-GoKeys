// Not scrollIntoView: on small screens, it would also scroll the page each time the pattern changes
export function scrollToCurrent(content: HTMLElement) {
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
