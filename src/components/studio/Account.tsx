import { useEffect, useState } from 'react';
import { api, type User, switchLibrary } from '../../persistence/account';
import { useStudioStore } from '../../stores/studioStore';

export function useAccount() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      void api<User | null>('session').then(next => {
        if (!live || (user !== undefined && user?.id === next?.id)) return;
        switchLibrary(next?.id ?? null);
        useStudioStore.setState({ presets: [], selectedPresetId: null });
        setUser(next);
      }).catch(() => { if (live && user === undefined) setUser(null); });
    };
    if (user === undefined) refresh();
    window.addEventListener('focus', refresh);
    return () => { live = false; window.removeEventListener('focus', refresh); };
  }, [user]);
  return user;
}

const button = 'rounded-lg border border-gv-line px-4 py-2 text-sm hover:border-gv-amber disabled:opacity-50';
const primary = 'rounded-lg bg-gv-amber px-4 py-2 text-sm font-semibold text-gv-bg disabled:opacity-50';

export default function Account({ user }: { user: User | null | undefined }) {
  const [message, setMessage] = useState('');
  if (user === undefined) return <p>Comprobando sesión…</p>;
  if (!user) return <nav aria-label="Cuenta" className="gv-panel mb-6 flex flex-wrap items-center gap-3 p-5">
    <div className="mr-auto">
      <p className="gv-title">Modo invitado</p>
      <p className="mt-1 text-sm">Inicia sesión para guardar tus presets en la nube.</p>
    </div>
    <a className={button} href="/login">Iniciar sesión</a>
    <a className={primary} href="/register">Crear cuenta</a>
  </nav>;

  return <section className="gv-panel mb-6 p-5" aria-label="Mi cuenta">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="gv-title">Mi cuenta</p><h2 className="mt-1 break-all font-semibold">{user.name} · {user.email}</h2></div>
      <div className="flex flex-wrap gap-2">
        <a className={button} href="#presets">Mis presets ↓</a>
        <button className={button} onClick={async () => {
          try { await api('logout'); location.replace('/'); }
          catch (e) { setMessage((e as Error).message); }
        }}>Cerrar sesión</button>
      </div>
    </div>
    <Plans owner={user.id} />
    <p role="status" className="mt-2 text-sm text-gv-amber">{message}</p>
  </section>;
}

type Plan = 'monthly' | 'yearly';
type Subscription = { plan: Plan; expires_at: string };
const labels = { monthly: 'Mensual · 1 mes', yearly: 'Anual · 1 año' };

function Plans({ owner }: { owner: string }) {
  const [plan, setPlan] = useState<Subscription | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let live = true;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    void api<Subscription | null>('plan', { owner })
      .then(data => { if (live) setPlan(data); })
      .catch(e => { if (live) setError(e.message); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; clearInterval(timer); };
  }, [owner]);

  async function change(next: Plan | null) {

    setBusy(true);
    setError('');
    try {
      setPlan(await api<Subscription | null>('change', { owner, plan: next }));
      setNow(Date.now());
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const active = plan && Date.parse(plan.expires_at) > now;
  return <div className="mt-4 border-t border-gv-line pt-4">
    <p className="gv-title">Suscripción · Demo sin cobros</p>
    <p role="status" className="my-2 text-sm">{busy ? 'Actualizando…' : error || (plan
      ? labels[plan.plan] + (active ? ' · Activa hasta ' : ' · Venció el ') + new Date(plan.expires_at).toLocaleString('es')
      : 'Sin suscripción activa')}</p>
    <p className="mb-3 text-xs text-gv-muted">Cada plan comienza al activarlo y reemplaza al anterior. Sin renovación automática. Cancelación inmediata.</p>
    <div className="flex flex-wrap gap-2">
      {(['monthly','yearly'] as const).map(id => <button key={id} disabled={busy || !!active && plan?.plan === id}
        className={active && plan?.plan === id ? primary : button} onClick={() => void change(id)}>{labels[id]}</button>)}
      {active && <button disabled={busy} className={button} onClick={() => void change(null)}>Cancelar plan</button>}
    </div>
  </div>;
}
