export function newId(): string {
    const t = Date.now().toString(16).padStart(12, '0');
    const r = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    return `${t}-${r}`;
}