import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../persistence/account';

const field = 'mt-2 block w-full rounded-lg border border-gv-line bg-gv-bg px-4 py-3';

export default function AuthPage({ register = false }: { register?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    void api('session').then(user => { if (user) location.replace('/'); }).catch(() => {});
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    if (register && password !== form.get('confirm')) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(register ? 'register' : 'login', { email, password, name: form.get('name') });
      location.replace('/');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-5 py-10">
    <a href="/" className="gv-title flex items-center justify-center gap-3">
      <svg aria-hidden="true" width="38" height="32" viewBox="0 0 38 32" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <path d="M3 13v6m6-12v18m6-22v26m6-19v12m6-16v20m6-13v6"/>
      </svg>GUITARVERSE
    </a>
    <section className="gv-panel p-6 sm:p-8">
      <h1 className="text-2xl font-semibold">{register ? 'Crea tu cuenta' : 'Inicia sesión'}</h1>
      <p className="mt-2 text-sm text-gv-muted">{        register ? 'Guarda tus presets y recupéralos en otro equipo.' : 'Vuelve a tu estudio y a tus presets.'}</p>
      <form className="mt-6 grid gap-4 text-sm" onSubmit={submit}>
        {register && <label>Nombre<input className={field} name="name" autoComplete="name" maxLength={80} required /></label>}
        <label>Correo electrónico<input className={field} type="email" name="email" autoComplete="email" required placeholder="tu@correo.com" /></label>
        <label>Contraseña<input className={field} type={visible ? 'text' : 'password'} name="password" required
          autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} placeholder={register ? 'Mínimo 8 caracteres' : ''} /></label>
        {register && <label>Confirmar contraseña<input className={field} name="confirm" type={visible ? 'text' : 'password'} autoComplete="new-password" required /></label>}
        <label className="flex items-center gap-2 text-gv-muted"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />Mostrar contraseña</label>
        {error && <p role="alert" className="text-gv-red">{error}</p>}
        <button className="rounded-lg bg-gv-amber py-3 font-semibold text-gv-bg disabled:opacity-50" disabled={busy}>
          {busy ? 'Procesando…' : register ? 'Crear cuenta' : 'Iniciar sesión'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm">{register ? '¿Ya tienes cuenta? ' : '¿Primera vez aquí? '}
        <a className="text-gv-amber underline" href={register ? '/login' : '/register'}>{register ? 'Inicia sesión' : 'Regístrate'}</a>
      </p>
    </section>
    <a className="text-center text-sm text-gv-muted hover:text-gv-text" href="/">Continuar como invitado →</a>
  </main>;
}
