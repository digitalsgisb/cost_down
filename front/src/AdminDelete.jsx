import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';

export function DeleteButton({ label, type = 'button', disabled, onClick }) {
  return (
    <button type={type} className="admin-delete-button" aria-label={label} title={label}
      disabled={disabled} onClick={onClick}>
      <Trash2 size={17} aria-hidden="true" />
    </button>
  );
}

export function AdminDeleteDialog({ type, label, description, onCancel, onDelete }) {
  const dialog = useRef(null);
  const [password, setPassword] = useState('');
  const needsPassword = type === 'department';

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function submit(event) {
    event.preventDefault();
    if (!needsPassword || password) onDelete(password);
  }

  return (
    <dialog ref={dialog} className="admin-delete-dialog"
      aria-labelledby="admin-delete-title" aria-describedby="admin-delete-description"
      onCancel={event => {
        event.preventDefault();
        onCancel();
      }}>
      <form onSubmit={submit}>
        <h2 id="admin-delete-title">Delete {label}?</h2>
        <p id="admin-delete-description" className="form-note">
          {needsPassword
            ? 'Enter your admin password to permanently delete this department.'
            : description ?? ('This will permanently delete the ' + type + '.')}
        </p>
        {needsPassword && (
          <label className="field">
            <span>Admin password</span>
            <input type="password" autoComplete="current-password" required
              maxLength={200} value={password}
              onChange={event => setPassword(event.target.value)} />
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="outline" onClick={onCancel}>Cancel</button>
          {type === 'activity'
            ? <button type="submit" className="primary confirm-activity-delete"><Trash2 size={16} aria-hidden="true" />Delete activity</button>
            : <DeleteButton type="submit" label={'Delete ' + type} disabled={needsPassword && !password} />}
        </div>
      </form>
    </dialog>
  );
}
