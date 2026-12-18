import React, { useState } from 'react';
import { AdminDeleteDialog, DeleteButton } from './AdminDelete';
import { addDepartment, removeCategory, removeDepartment, saveCategory, updateDepartment } from './api';
import { useCatalog } from './CatalogContext';

const blankDepartment = { id: '', name: '', code: '', pic: '' };
const blankCategory = { key: '', label: '' };
const departmentDraft = entry => ({
  id: entry.id, name: entry.name, code: entry.code ?? '', pic: entry.pic ?? '',
});

export function AdminCatalog({ onChange, busy }) {
  const catalog = useCatalog();
  const [department, setDepartment] = useState(blankDepartment);
  const [category, setCategory] = useState(blankCategory);
  const [deletion, setDeletion] = useState(null);
  const currentDepartment = catalog.departments.find(entry => entry.id === department.id);
  const currentCategory = catalog.categories.find(entry => entry.name === category.key);

  function selectDepartment(value) {
    const entry = catalog.departments.find(item => String(item.id) === value);
    setDepartment(entry ? departmentDraft(entry) : blankDepartment);
  }

  function selectCategory(key) {
    const entry = catalog.categories.find(item => item.name === key);
    setCategory(entry ? { key, label: entry.label } : blankCategory);
  }

  function submitDepartment(event) {
    event.preventDefault();
    if (busy) return;
    const { id, ...details } = department;
    const name = details.name.trim();
    const entry = { id: id || 'pending', name, label: name, code: details.code, pic: details.pic.trim() };
    const departments = id
      ? catalog.departments.map(d => d.id === id ? entry : d)
      : [...catalog.departments, entry];
    setDepartment(departmentDraft(entry));
    onChange({
      preview: { departments, categories: catalog.categories },
      saving: 'Saving department…',
      success: id ? 'Department updated.' : 'Department added.',
      request: () => id ? updateDepartment(id, details) : addDepartment(details),
      commit: lists => {
        const saved = lists.departments.find(d => d.id === id);
        setDepartment(saved ? departmentDraft(saved) : blankDepartment);
      },
      rollback: () => {
        setDepartment(department);
      },
    });
  }

  function submitCategory(event) {
    event.preventDefault();
    if (busy) return;
    const { key } = category;
    const label = category.label.trim();
    const entry = { name: key || 'pending:' + label, label };
    const categories = (key
      ? catalog.categories.map(c => c.name === key ? entry : c)
      : [...catalog.categories, entry]).sort((a, b) => a.label.localeCompare(b.label));
    setCategory({ key: entry.name, label });
    onChange({
      preview: { departments: catalog.departments, categories },
      saving: 'Saving category…',
      success: key ? 'Category updated.' : 'Category added.',
      request: () => saveCategory(category),
      commit: lists => {
        const saved = lists.categories.find(c => c.name === key);
        setCategory(saved ? { key, label: saved.label } : blankCategory);
      },
      rollback: () => {
        setCategory(category);
      },
    });
  }

  function confirmDeletion(password) {
    if (busy) return;
    const { type, id, label } = deletion;
    const isDepartment = type === 'department';
    setDeletion(null);
    if (isDepartment) setDepartment(blankDepartment);
    else setCategory(blankCategory);
    onChange({
      preview: {
        departments: isDepartment ? catalog.departments.filter(d => d.id !== id) : catalog.departments,
        categories: isDepartment ? catalog.categories : catalog.categories.filter(c => c.name !== id),
      },
      saving: 'Deleting ' + type + '…',
      success: (isDepartment ? 'Department' : 'Category') + ' "' + label + '" deleted.',
      request: () => isDepartment ? removeDepartment(id, password) : removeCategory(id),
      rollback: () => {
        if (isDepartment) setDepartment(department);
        else setCategory(category);
      },
    });
  }

  return (
    <section className="panel" aria-labelledby="catalog-editor-title">
      <div className="panel-header"><h2 id="catalog-editor-title">Edit</h2></div>
      <div className="catalog-editors">
        <form onSubmit={submitDepartment}>
          <h3>Departments</h3>
          <label className="field">
            <span>Department to edit</span>
            <select aria-label="Department to edit" value={department.id} disabled={busy} onChange={event => selectDepartment(event.target.value)}>
              <option value="">Add new department</option>
              {catalog.departments.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </select>
          </label>
          <div className="catalog-department-fields">
            <label className="field">
              <span>Department name</span>
              <input required maxLength={100} value={department.name} disabled={busy}
                onChange={event => setDepartment({ ...department, name: event.target.value })} />
            </label>
            <label className="field">
              <span>Department ID code</span>
              <input required pattern="[A-Za-z]{2}" maxLength={2} value={department.code}
                disabled={busy}
                onChange={event => setDepartment({ ...department, code: event.target.value.toUpperCase() })} />
            </label>
          </div>
          <label className="field">
            <span>Department PIC</span>
            <input maxLength={100} value={department.pic} disabled={busy}
              onChange={event => setDepartment({ ...department, pic: event.target.value })} />
          </label>
          <div className="catalog-editor-actions">
            {currentDepartment && <DeleteButton label={'Delete department ' + currentDepartment.label} disabled={busy}
              onClick={() => setDeletion({ type: 'department', id: currentDepartment.id, label: currentDepartment.label })} />}
            <button className="primary" disabled={busy}>{department.id ? 'Save department' : 'Add department'}</button>
          </div>
        </form>

        <form onSubmit={submitCategory}>
          <h3>Categories</h3>
          <label className="field">
            <span>Category to edit</span>
            <select aria-label="Category to edit" value={category.key} disabled={busy} onChange={event => selectCategory(event.target.value)}>
              <option value="">Add new category</option>
              {catalog.categories.map(entry => <option key={entry.name} value={entry.name}>{entry.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Category name</span>
            <input required maxLength={100} value={category.label} disabled={busy}
              onChange={event => setCategory({ ...category, label: event.target.value })} />
          </label>
          <div className="catalog-editor-actions">
            {currentCategory && <DeleteButton label={'Delete category ' + currentCategory.label} disabled={busy}
              onClick={() => setDeletion({ type: 'category', id: currentCategory.name, label: currentCategory.label })} />}
            <button className="primary" disabled={busy}>{category.key ? 'Save category' : 'Add category'}</button>
          </div>
        </form>
      </div>

      {deletion && (
        <AdminDeleteDialog type={deletion.type} label={deletion.label}
          onCancel={() => setDeletion(null)} onDelete={confirmDeletion} />
      )}
    </section>
  );
}
