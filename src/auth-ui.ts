import { authApi, setToken } from "./api";
import type { AuthResponse } from "./api";

export type AuthResult = { id: number; username: string };

type AuthMode = "login" | "register";

export class AuthUI {
  private container: HTMLElement;
  private mode: AuthMode = "login";
  private resolvePromise!: (user: AuthResult) => void;
  private overlay: HTMLElement | null = null;
  private errorEl: HTMLElement | null = null;
  private submitBtn: HTMLButtonElement | null = null;
  private usernameInput: HTMLInputElement | null = null;
  private passwordInput: HTMLInputElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  waitForLogin(): Promise<AuthResult> {
    return new Promise((resolve) => {
      this.resolvePromise = resolve;
      this.render();
      this.bindEvents();
      // Automatically try to restore session
      void this.tryRestoreSession();
    });
  }

  private async tryRestoreSession(): Promise<void> {
    const savedToken = localStorage.getItem("music_jwt");
    if (!savedToken) return;

    try {
      const res = await authApi.me();
      setToken(savedToken);
      this.destroy();
      this.resolvePromise(res.user);
    } catch {
      localStorage.removeItem("music_jwt");
    }
  }

  private render(): void {
    this.overlay = document.createElement("div");
    this.overlay.className = "mp-auth-overlay";
    this.overlay.innerHTML = `
      <div class="mp-auth-card">
        <div class="mp-auth-header">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="9" cy="18" r="4"/><circle cx="18" cy="17" r="3"/><path d="M13 4v12.5"/><path d="M22 4h-9l-2-2H6a2 2 0 0 0-2 2v12"/><path d="M9 14V5.5l7-3V16"/>
          </svg>
          <h2>Vinyl</h2>
        </div>
        <div class="mp-auth-tabs">
          <button class="mp-auth-tab" data-mode="login">Login</button>
          <button class="mp-auth-tab" data-mode="register">Register</button>
        </div>
        <form class="mp-auth-form" id="auth-form">
          <div class="mp-auth-error" id="auth-error" style="display:none"></div>
          <input type="text" class="mp-input" id="auth-username" placeholder="Username" required minlength="2" autocomplete="username" />
          <input type="password" class="mp-input" id="auth-password" placeholder="Password" required minlength="4" autocomplete="current-password" />
          <button type="submit" class="mp-btn mp-btn-primary mp-auth-submit" id="auth-submit">Login</button>
        </form>
      </div>
    `;

    this.container.appendChild(this.overlay);
    this.errorEl = this.overlay.querySelector("#auth-error");
    this.submitBtn = this.overlay.querySelector("#auth-submit");
    this.usernameInput = this.overlay.querySelector("#auth-username");
    this.passwordInput = this.overlay.querySelector("#auth-password");
    this.updateTabState();
  }

  private bindEvents(): void {
    if (!this.overlay) return;

    this.overlay.querySelectorAll(".mp-auth-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        this.mode = (tab as HTMLElement).dataset.mode as AuthMode;
        this.updateTabState();
        this.clearError();
        (this.overlay!.querySelector("#auth-form") as HTMLFormElement).reset();
      });
    });

    this.overlay.querySelector("#auth-form")!.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.handleSubmit();
    });

    setTimeout(() => this.usernameInput?.focus(), 100);
  }

  private updateTabState(): void {
    if (!this.overlay) return;
    this.overlay.querySelectorAll(".mp-auth-tab").forEach((tab) => {
      const el = tab as HTMLElement;
      el.classList.toggle("active", el.dataset.mode === this.mode);
    });
    if (this.submitBtn) {
      this.submitBtn.textContent = this.mode === "login" ? "Login" : "Create Account";
    }
  }

  private async handleSubmit(): Promise<void> {
    const username = this.usernameInput?.value.trim();
    const password = this.passwordInput?.value;

    if (!username || !password) return;

    this.setLoading(true);
    this.clearError();

    try {
      let res: AuthResponse;
      if (this.mode === "login") {
        res = await authApi.login(username, password);
      } else {
        res = await authApi.register(username, password);
      }

      setToken(res.token);
      this.destroy();
      this.resolvePromise(res.user);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Connection failed. Is the server running?";
      this.showError(message);
    } finally {
      this.setLoading(false);
    }
  }

  private setLoading(loading: boolean): void {
    if (this.submitBtn) {
      this.submitBtn.disabled = loading;
      this.submitBtn.textContent = loading
        ? "Please wait..."
        : this.mode === "login"
          ? "Login"
          : "Create Account";
    }
  }

  private showError(msg: string): void {
    if (this.errorEl) {
      this.errorEl.textContent = msg;
      this.errorEl.style.display = "block";
    }
  }

  private clearError(): void {
    if (this.errorEl) {
      this.errorEl.textContent = "";
      this.errorEl.style.display = "none";
    }
  }

  private destroy(): void {
    this.overlay?.remove();
    this.overlay = null;
  }
}
