/** A team name cut to a length that fits a table header or a score line ("W" x 80 would stretch the page sideways). */
export const clipName = (name: string, max = 28): string => (name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name);
