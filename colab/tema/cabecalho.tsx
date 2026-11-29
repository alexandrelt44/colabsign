"use client";

// ColabSign: o topo de página do ColabOS no lugar do cartão branco do
// SignuDoc. Entra no build no lugar de src/components/shared/page-header.tsx
// (colab/tema/ganchos.mjs), com as mesmas props: rótulo do produto em caixa
// alta, título em Outfit 34 (28 no celular), uma linha embaixo e as ações à
// direita, alinhadas pela base do título. Sem barra de topo no desktop: o
// título é o topo.

import type { ReactNode } from "react";

import { useBranding } from "@/components/layout/branding-provider";

type PageHeaderProps = {
  action?: ReactNode;
  description?: string;
  title: string;
};

export function PageHeader({ action, description, title }: PageHeaderProps) {
  const { productName } = useBranding();

  return (
    <div className="colab-cabecalho" data-animate="enter">
      <div className="min-w-0">
        <p className="colab-cabecalho-rotulo">{productName}</p>
        <h1 className="colab-cabecalho-titulo">{title}</h1>
        {description ? (
          <p className="colab-cabecalho-subtitulo">{description}</p>
        ) : null}
      </div>
      {action ? <div className="colab-cabecalho-acoes">{action}</div> : null}
    </div>
  );
}
