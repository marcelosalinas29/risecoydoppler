import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Eye, EyeOff, KeyRound } from 'lucide-react';

const MIN_LARGO = 10;

const CambiarContrasena = () => {
  const { user } = useAuth();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [visible, setVisible] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trabajando) return;
    setError(null);
    setAviso(null);

    if (!actual || !nueva || !repetida) {
      setError('Completá los tres campos.');
      return;
    }
    if (nueva.length < MIN_LARGO) {
      setError(`La contraseña nueva debe tener ${MIN_LARGO} caracteres o más.`);
      return;
    }
    if (nueva !== repetida) {
      setError('La contraseña nueva y su repetición no coinciden.');
      return;
    }
    if (nueva === actual) {
      setError('La contraseña nueva tiene que ser distinta de la actual.');
      return;
    }
    if (!user?.email) {
      setError('No se pudo comprobar la contraseña actual. Probá de nuevo.');
      return;
    }

    setTrabajando(true);
    try {
      const { error: errorActual } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: actual,
      });
      if (errorActual) {
        const invalidas =
          errorActual.code === 'invalid_credentials' ||
          /invalid login credentials/i.test(errorActual.message ?? '');
        setError(
          invalidas
            ? 'La contraseña actual no es correcta.'
            : 'No se pudo comprobar la contraseña actual. Probá de nuevo.',
        );
        return;
      }

      const { error: errorCambio } = await supabase.auth.updateUser({
        password: nueva,
        current_password: actual,
      });
      if (errorCambio) {
        const debil =
          errorCambio.code === 'weak_password' || errorCambio.name === 'AuthWeakPasswordError';
        setError(
          debil
            ? 'Esa contraseña es fácil de adivinar o ya se filtró en internet. Elegí otra.'
            : 'No se pudo cambiar la contraseña.',
        );
        return;
      }

      setActual('');
      setNueva('');
      setRepetida('');
      setVisible(false);

      const { error: errorSesiones } = await supabase.auth.signOut({ scope: 'others' });
      if (errorSesiones) {
        setError('La contraseña se cambió, pero no se pudieron cerrar las sesiones de otros equipos.');
        return;
      }

      setAviso('Contraseña cambiada. Se cerraron las sesiones de esta cuenta en los demás equipos.');
      toast.success('Contraseña cambiada');
    } catch {
      setError('No se pudo cambiar la contraseña. Probá de nuevo.');
    } finally {
      setTrabajando(false);
    }
  };

  const tipo = visible ? 'text' : 'password';

  return (
    <div className="bg-card border border-border rounded-xl p-4 shadow-sm">
      <h2 className="font-semibold flex items-center gap-2">
        <KeyRound className="w-4 h-4" />
        Cambiar mi contraseña
      </h2>
      <form onSubmit={handleSubmit} className="space-y-3 mt-3" noValidate>
        {user?.email && (
          <p className="text-xs text-muted-foreground break-all">
            Cuenta: <span className="font-medium text-foreground">{user.email}</span>
          </p>
        )}

        {aviso && (
          <p role="status" className="text-sm rounded-lg border border-border bg-muted/50 p-2">
            {aviso}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive rounded-lg border border-destructive/40 bg-destructive/10 p-2">
            {error}
          </p>
        )}

        <div className="space-y-1">
          <Label htmlFor="contrasena-actual">Contraseña actual</Label>
          <Input
            id="contrasena-actual"
            type={tipo}
            autoComplete="current-password"
            className="normal-case"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            disabled={trabajando}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="contrasena-nueva">Contraseña nueva</Label>
          <Input
            id="contrasena-nueva"
            type={tipo}
            autoComplete="new-password"
            className="normal-case"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            disabled={trabajando}
          />
          <p className="text-xs text-muted-foreground">Mínimo {MIN_LARGO} caracteres.</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="contrasena-repetida">Repetir contraseña nueva</Label>
          <Input
            id="contrasena-repetida"
            type={tipo}
            autoComplete="new-password"
            className="normal-case"
            value={repetida}
            onChange={(e) => setRepetida(e.target.value)}
            disabled={trabajando}
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="px-2"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="w-4 h-4 mr-2" /> : <Eye className="w-4 h-4 mr-2" />}
          {visible ? 'Ocultar lo escrito' : 'Mostrar lo escrito'}
        </Button>

        <Button type="submit" className="w-full" disabled={trabajando}>
          {trabajando ? 'Cambiando...' : 'Cambiar contraseña'}
        </Button>
      </form>
    </div>
  );
};

export default CambiarContrasena;
