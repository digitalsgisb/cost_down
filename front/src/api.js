// Talks to the server in ../../server, which stores everything in PostgreSQL.
import { fingerprint } from './domain.js';

const tokenKey = 'costdown-token';
// Called when the server says the session has ended.
let onExpired = () => {};
export const setSessionExpiredHandler = handler => { onExpired = handler; };

export const hasSession = () => Boolean(sessionStorage.getItem(tokenKey));
export const clearSession = () => sessionStorage.removeItem(tokenKey);

async function api(path, { method, body } = {}) {
  const token = sessionStorage.getItem(tokenKey);
  const unavailable = 'Server unavailable. Start the server, then try again.';
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: method || (body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Error(unavailable);
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.status === 401 && token && token === sessionStorage.getItem(tokenKey) && path !== '/login') {
    clearSession();
    onExpired();
  }
  if (!response.ok) throw Error(data?.error || unavailable);
  return data;
}

export async function signIn(username, password) {
  const { token, user } = await api('/login', { body: { username, password } });
  sessionStorage.setItem(tokenKey, token);
  return user;
}

export function signOut() {
  // api captures the current token before its first await. An old logout
  // response must never clear a subsequent sign-in.
  const request = api('/logout', { method: 'POST' }).catch(() => {});
  clearSession();
  return request;
}

export const readIdentity = () => api('/me');
export const readCatalog = () => api('/catalog');
export const readActivities = () => api('/activities');
export const saveActivity = (activity, previous) =>
  api('/activities', {
    body: {
      activity: previous ? activity : { ...activity, id: '' },
      version: previous ? fingerprint(previous) : null,
    },
  });

export const removeActivity = row => api(`/activities/${row._key}`, {
  method: 'DELETE', body: { version: fingerprint(row) },
});

// Admin only. The server checks this too.
export const addDepartment = department => api('/departments', { body: department });
export const updateDepartment = (id, department) =>
  api(`/departments/${id}`, { method: 'PATCH', body: department });
export const removeDepartment = (id, password) =>
  api(`/departments/${id}`, { method: 'DELETE', body: { password } });
export const saveCategory = category => api('/categories', { body: category });
export const removeCategory = key => api('/categories', { method: 'DELETE', body: { key } });
export const readUsers = () => api('/users');
export const addUser = user => api('/users', { body: user });
export const removeUser = id => api(`/users/${id}`, { method: 'DELETE' });
