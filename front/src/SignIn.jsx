import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { signIn } from './api';
import logo from './assets/logo.png';
import './signin.css';

export function SignIn({ onSignedIn, notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(username, password);
      onSignedIn();
    } catch (failure) {
      setError(failure.message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <main className="signin">
      <aside className="signin-hero">
        {/* Decorative rings */}
        <svg viewBox="0 0 983 955" preserveAspectRatio="xMinYMin slice" aria-hidden="true">
          <circle cx="-100" cy="1150" r="815" />
          <circle cx="-100" cy="1150" r="975" />
          <circle cx="-100" cy="1150" r="1140" />
        </svg>

        <div className="signin-hero-content">
          <div className="signin-brand">
            <img src={logo} alt="" width="56" height="56" />
            <span>Cost Down</span>
          </div>
          <p className="signin-eyebrow">Operations workspace</p>
          <h2>Less cost.<br />More clarity.</h2>
          <p className="signin-intro">
            Track cost down activities and savings across your departments in one workspace.
          </p>
          <span className="signin-accent" />
          <div className="signin-owner">
            <span aria-hidden="true">©</span> Digital Transformation Unit
          </div>
        </div>
      </aside>

      <section className="signin-side">
        <form aria-label="Sign in" className="signin-form" onSubmit={submit}>
          {/* Phones have no room for the blue panel, so the logo appears here instead. */}
          <img className="signin-form-logo" src={logo} alt="" width="52" height="52" />
          <p className="signin-eyebrow">Cost Down</p>
          <h1>Welcome back</h1>
          <p className="signin-subtitle">Sign in to your internal workspace.</p>
          {notice && <p className="signin-notice" role="status">{notice}</p>}

          <label>
            <span>Username</span>
            <input required autoFocus autoComplete="username" value={username}
              onChange={event => setUsername(event.target.value)} />
          </label>
          <label>
            <span>Password</span>
            <input required type="password" autoComplete="current-password" maxLength={200}
              value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {error && <p role="alert" className="signin-error">{error}</p>}

          <button disabled={busy}>
            {busy ? 'Signing in…' : <>Sign in <ArrowRight size={18} aria-hidden="true" /></>}
          </button>
          <p className="signin-footnote">Private workspace · Cost Down</p>
        </form>
      </section>
    </main>
  );
}
