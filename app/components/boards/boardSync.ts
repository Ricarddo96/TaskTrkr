/**
 * Coordina las actualizaciones que llegan del servidor (cambios de otros usuarios) con lo
 * que el usuario está haciendo en este momento. Sin esto, un `router.refresh()` pisaría un
 * arrastre en curso o una acción optimista que aún no ha llegado al servidor: la respuesta
 * se calculó ANTES de ese cambio y lo desharía.
 *
 * Reglas:
 *  1. No se pide un refresco mientras hay actividad local (arrastre, acciones sin terminar,
 *     animación de salida) ni mientras hay otro refresco en curso.
 *  2. Los datos del servidor solo se aplican si ninguna actividad local ha empezado o
 *     terminado desde que se pidieron. Si no, se descartan y se vuelven a pedir cuando el
 *     usuario queda libre.
 *  3. Los avisos seguidos se agrupan en un solo refresco.
 *
 * Es una clase sin React para poder probarla con temporizadores simulados.
 */
/** Los avisos que llegan con menos de esto entre sí se agrupan en un solo refresco. */
export const REFRESH_DELAY_MS = 250;

export class BoardSync {
  private busy = 0;
  /** Sube al empezar y al terminar cualquier actividad local */
  private version = 0;
  /** `version` en el momento de pedir el refresco; null si no hay ninguno esperando datos */
  private requested: number | null = null;
  /** Llegaron datos que no se pudieron aplicar: hay que pedirlos otra vez */
  private stale = false;
  private dirty = false;
  private inFlightSince: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private refresh: (() => void) | null = null;

  constructor(
    private readonly delayMs = REFRESH_DELAY_MS,
    /** Un refresco que no avisa de que ha terminado no bloquea para siempre */
    private readonly inFlightTimeoutMs = 15_000
  ) {}

  isBusy() {
    return this.busy > 0;
  }

  /**
   * Marca actividad local hasta llamar a la función devuelta (que se puede llamar varias
   * veces). Para lo que dura un arrastre o una animación; para una promesa, `track`.
   */
  begin(): () => void {
    this.busy++;
    this.version++;
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.busy--;
      this.version++;
      if (this.busy === 0) this.becameIdle();
    };
  }

  /** Actividad local mientras `promise` está pendiente. Devuelve la misma promesa. */
  track<T>(promise: Promise<T>): Promise<T> {
    const end = this.begin();
    return promise.finally(end);
  }

  /** Quien hace el refresco (el hook de eventos). Devuelve la función para desconectarlo. */
  attach(refresh: () => void): () => void {
    this.refresh = refresh;
    return () => {
      if (this.refresh === refresh) this.refresh = null;
      clearTimeout(this.timer);
    };
  }

  /** Otro usuario cambió el tablero: hay que volver a pedir los datos. */
  markChanged() {
    this.dirty = true;
    this.schedule();
  }

  /** El refresco pedido ha terminado (con datos nuevos o con error). */
  refreshSettled() {
    if (this.inFlightSince === null) return;
    this.inFlightSince = null;
    this.becameIdle();
  }

  /**
   * Llegaron datos del servidor: ¿se pueden aplicar al estado local? Quien los recibe
   * (BoardWithDragDrop) debe ignorarlos si devuelve false; se vuelven a pedir solos.
   */
  acceptServerData(): boolean {
    const accept = !this.isBusy() && (this.requested === null || this.requested === this.version);
    this.requested = null;
    if (!accept) {
      this.stale = true;
      if (!this.isBusy()) this.becameIdle(); // los pidió otro: ya no hay actividad que esperar
    }
    return accept;
  }

  private becameIdle() {
    if (this.stale) {
      this.stale = false;
      this.dirty = true;
    }
    if (this.dirty) this.schedule();
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), this.delayMs);
  }

  private run() {
    if (!this.dirty || !this.refresh) return;
    // Se reintenta solo: al terminar la actividad (becameIdle) o el refresco (refreshSettled)
    if (this.isBusy()) return;
    if (this.inFlightSince !== null) {
      const remaining = this.inFlightTimeoutMs - (Date.now() - this.inFlightSince);
      if (remaining > 0) {
        // Por si el refresco en curso nunca avisa de que terminó: se reintenta al caducar
        this.timer = setTimeout(() => this.run(), remaining);
        return;
      }
    }
    this.dirty = false;
    this.inFlightSince = Date.now();
    this.requested = this.version;
    this.refresh();
  }
}
