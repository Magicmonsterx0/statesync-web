const base = (import.meta.env.VITE_API_URL as string) || '';

async function request<T>(path: string, opts: RequestInit = {}, token?: string): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.headers) Object.assign(headers, opts.headers as any);
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(base + path, { ...opts, headers });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.json();
}

export const api = {
    login: (name: string) => request<{ userId: string; token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ name }) }),
    createSession: (token: string) => request<{ sessionId: string; version: number; state: any }>('/api/sessions', { method: 'POST' }, token),
    getState: (sessionId: string, token: string) => request<any>(`/api/sessions/${sessionId}/state`, {}, token),
};