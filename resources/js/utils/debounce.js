/**
 * Simple debounce utility.
 *
 * @param {Function} fn    — Function to debounce
 * @param {number}   delay — Delay in milliseconds
 * @returns {Function}
 */
export function debounce(fn, delay = 300) {
    let timeoutId;
    return (...args) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => fn(...args), delay);
    };
}
