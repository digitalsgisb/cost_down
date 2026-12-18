import React, { useEffect, useState } from 'react';
import { addUser, readUsers, removeUser } from './api';
import { useCatalog } from './CatalogContext';
import { AdminDeleteDialog, DeleteButton } from './AdminDelete';
import { roleLabels } from './domain.js';

const blank = { username: '', password: '', role: 'department', departmentId: '' };

export function AdminUsers({ currentUserId, pending, write }) {
  const catalog = useCatalog();
  const [confirmed, setUsers] = useState(null);
  const users = pending?.users ?? confirmed ?? [];
  const [form, setForm] = useState(blank);
  const [message, setMessage] = useState('');
  const busy = !!pending || !confirmed;
  const [userToDelete, setUserToDelete] = useState(null);
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));

  useEffect(() => {
    let current = true;
    readUsers().then(list => {
      if (current) setUsers(list);
    }).catch(error => {
      if (current) setMessage(error.message);
    });
    return () => { current = false; };
  }, []);

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    const { departmentId, ...details } = form;
    const department = form.role === 'department'
      ? catalog.departments.find(item => String(item.id) === departmentId)
      : null;
    const entry = {
      user_id: 'pending', username: form.username.trim(), role: form.role,
      d_id: department?.id ?? null, department_name: department?.name ?? null,
    };
    const withUser = user => [...confirmed, user].sort((a,b) => a.username.localeCompare(b.username));
    setForm(blank);
    write({
      preview: { admin: true, users: withUser(entry) },
      saving: 'Adding user…',
      success: 'User "' + entry.username + '" added.',
      request: () => addUser({ ...details, departmentName: department?.name }),
      commit: saved => setUsers(withUser(saved)),
      rollback: () => setForm({ ...form, password: '' }),
    });
  }

  function confirmDeletion() {
    if (busy) return;
    const remaining = confirmed.filter(user => user.user_id !== userToDelete.user_id);
    setUserToDelete(null);
    write({
      preview: { admin: true, users: remaining },
      saving: 'Deleting user…',
      success: 'User "' + userToDelete.username + '" deleted.',
      request: () => removeUser(userToDelete.user_id),
      commit: () => setUsers(remaining),
    });
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Users</h2>
          <p>
            Create user accounts and assign department access.
          </p>
        </div>
      </div>

      <form onSubmit={submit} style={{ padding: 24 }}>
        <div className="form-grid">
          <label className="field">
            <span>Username</span>
            <input required maxLength={50} autoComplete="off" value={form.username}
              disabled={busy} onChange={event => set('username', event.target.value)} />
          </label>
          <label className="field">
            <span>Password (at least 8 characters)</span>
            <input required type="password" minLength={8} maxLength={200} autoComplete="new-password"
              value={form.password} disabled={busy}
              onChange={event => set('password', event.target.value)} />
          </label>
          <label className="field">
            <span>User type</span>
            <select aria-label="User type" value={form.role} disabled={busy}
              onChange={event => set('role', event.target.value)}>
              {Object.entries(roleLabels).map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </label>
          {form.role === 'department' && (
            <label className="field">
              <span>Department</span>
              <select aria-label="User department" required value={form.departmentId}
                disabled={busy} onChange={event => set('departmentId', event.target.value)}>
                <option value="">Select a department</option>
                {catalog.departments.map(department => (
                  <option key={department.id} value={department.id}>{department.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="outline" disabled={busy} onClick={() => setForm(blank)}>
            Clear
          </button>
          <button className="primary" disabled={busy}>Add user</button>
        </div>
        {!confirmed && <p role="status">{message || 'Loading users…'}</p>}
      </form>

      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Username</th><th>User type</th><th>Department</th><th /></tr>
          </thead>
          <tbody>
            {users.map(user => (
              <tr key={user.user_id}>
                <td><b>{user.username}</b></td>
                <td>{roleLabels[user.role] || user.role}</td>
                <td>{catalog.departments.find(department => department.id === user.d_id)?.label || user.department_name || '-'}</td>
                <td>
                  {user.user_id === currentUserId ? 'You' : (
                    <DeleteButton label={`Delete user ${user.username}`} disabled={busy}
                      onClick={() => setUserToDelete(user)} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {userToDelete && (
        <AdminDeleteDialog type="user" label={userToDelete.username}
          onCancel={() => setUserToDelete(null)} onDelete={confirmDeletion} />
      )}
    </section>
  );
}
