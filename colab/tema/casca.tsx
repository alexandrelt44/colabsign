"use client";

// ColabSign: a casca do ColabOS no lugar da barra de topo do SignuDoc.
//
// Entra no build no lugar de src/components/layout/app-shell.tsx
// (colab/tema/ganchos.mjs), com as mesmas props. Desenho em
// docs/design-system/componentes.md do colabtools, "Casca": lateral escura de
// 232 px com a marca, os módulos (item atual em chip creme) e a conta no
// rodapé; até 768 px, barra escura de 56 px com o menu em gaveta à esquerda.
// Classes em colab/tema/colabos.css (parte 4). Os textos ficam em inglês,
// como no upstream, e saem em português pela tradução do build (colab/i18n).

import {
  FilePlus2,
  FileText,
  LayoutTemplate,
  LogOut,
  Menu,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useBranding } from "@/components/layout/branding-provider";
import {
  primaryNavItems,
  type ShellNavItem,
} from "@/components/layout/nav-items";
import { authClient } from "@/lib/auth/client";
import { getInitials } from "@/lib/initials";

import { PRODUTO } from "./produto";

type AppShellProps = {
  children: ReactNode;
  /** Shown to the administrator until email can reach signers. */
  showEmailSetupNotice?: boolean;
  user: {
    email: string;
    name: string;
  };
};

type ShellSection =
  "documents" | "new-envelope" | "settings" | "templates" | "workspace";

const NAV_ICONS: Record<string, LucideIcon> = {
  "/dashboard": FileText,
  "/envelopes/new": FilePlus2,
  "/settings": Settings,
  "/templates": LayoutTemplate,
};

export function AppShell({
  children,
  showEmailSetupNotice = false,
  user,
}: AppShellProps) {
  const pathname = usePathname() ?? "/dashboard";
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const currentSection = resolveSection(pathname);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);

    const result = await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          router.replace("/login");
        },
      },
    });

    if (result.error) {
      setIsSigningOut(false);
    }
  }

  const sidebar = (
    <ShellSidebar
      currentSection={currentSection}
      isSigningOut={isSigningOut}
      onSignOut={() => void handleSignOut()}
      user={user}
    />
  );

  return (
    <div className="colab-casca">
      {sidebar}

      <div className="colab-principal">
        <header className="colab-topo-celular">
          <button
            aria-expanded={menuOpen}
            aria-label="Open menu"
            className="colab-icone-botao"
            onClick={() => setMenuOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" />
          </button>
          <ShellBrand />
        </header>

        {menuOpen ? (
          <MobileMenu onClose={closeMenu}>
            <ShellSidebar
              currentSection={currentSection}
              isSigningOut={isSigningOut}
              onClose={closeMenu}
              onSignOut={() => void handleSignOut()}
              user={user}
            />
          </MobileMenu>
        ) : null}

        <main className="colab-conteudo">
          {showEmailSetupNotice && currentSection !== "settings" ? (
            <div className="colab-aviso-email" role="status">
              <p className="text-sm leading-6">
                <span className="font-bold">Email is not set up yet.</span>{" "}
                Until it is, signers and new users will not receive messages
                from this site.
              </p>
              <Link className="text-sm" href="/settings#organization">
                Finish email setup
              </Link>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}

/** A marca do ColabOS (quadrado rosa com a grade 2×2) e o nome do produto. */
function ShellBrand() {
  return (
    <Link aria-label={PRODUTO} className="colab-marca" href="/dashboard">
      <span aria-hidden="true" className="colab-marca-icone">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span className="colab-marca-nome">{PRODUTO}</span>
    </Link>
  );
}

/** A organização, no lugar do seletor de empresa do ColabOS (o SignuDoc tem uma só). */
function ShellOrganization() {
  const { organizationName } = useBranding();

  if (!organizationName) {
    return null;
  }

  return (
    <div className="colab-empresa">
      <span className="colab-empresa-rotulo">Organization</span>
      <span className="colab-empresa-nome">{organizationName}</span>
    </div>
  );
}

function ShellSidebar({
  currentSection,
  isSigningOut,
  onClose,
  onSignOut,
  user,
}: {
  currentSection: ShellSection;
  isSigningOut: boolean;
  onClose?: () => void;
  onSignOut: () => void;
  user: AppShellProps["user"];
}) {
  const initials = getInitials(user.name, { max: 2 }) || "SU";

  return (
    <aside className="colab-lateral">
      <div className="colab-menu-celular-topo">
        <ShellBrand />
        {onClose ? (
          <button
            aria-label="Close menu"
            className="colab-icone-botao"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <ShellOrganization />

      <nav aria-label="Workspace" className="colab-nav">
        {primaryNavItems.map((item) => (
          <ShellNavLink
            currentSection={currentSection}
            item={item}
            key={item.href}
          />
        ))}
      </nav>

      <div className="colab-conta">
        <p className="colab-conta-rotulo">Signed in as</p>
        <div className="colab-conta-pessoa">
          <span aria-hidden="true" className="colab-avatar">
            {initials}
          </span>
          <span className="min-w-0">
            <span className="colab-conta-nome">{user.name}</span>
            <span className="colab-conta-email">{user.email}</span>
          </span>
        </div>
        <div className="colab-conta-acoes">
          <button
            className="colab-conta-botao"
            disabled={isSigningOut}
            onClick={onSignOut}
            type="button"
          >
            <LogOut aria-hidden="true" />
            {isSigningOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </div>
    </aside>
  );
}

function ShellNavLink({
  currentSection,
  item,
}: {
  currentSection: ShellSection;
  item: ShellNavItem;
}) {
  const isActive = currentSection === resolveSection(item.href);
  const Icon = NAV_ICONS[item.href] ?? FileText;

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      className="colab-nav-item"
      href={item.href}
    >
      <Icon aria-hidden="true" />
      {item.label}
    </Link>
  );
}

/** Gaveta à esquerda com véu; Esc fecha e o foco volta para o botão. */
function MobileMenu({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("a, button");

    first?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div
      aria-label="Menu"
      aria-modal="true"
      className="colab-menu-celular"
      // Escolher um destino fecha o menu.
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest("a")) {
          onClose();
        }
      }}
      ref={panel}
      role="dialog"
    >
      <button
        aria-label="Close menu"
        className="colab-menu-celular-veu"
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      {children}
    </div>
  );
}

// Igual ao app-shell.tsx do upstream: qual módulo fica marcado.
function resolveSection(pathname: string): ShellSection {
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return "settings";
  }

  if (
    pathname === "/envelopes/new" ||
    pathname.startsWith("/envelopes/new/") ||
    /^\/envelopes\/[^/]+\/(review|signers)$/.test(pathname)
  ) {
    return "new-envelope";
  }

  if (pathname === "/dashboard" || /^\/envelopes\/[^/]+$/.test(pathname)) {
    return "documents";
  }

  if (pathname === "/templates" || pathname.startsWith("/templates/")) {
    return "templates";
  }

  return "workspace";
}
