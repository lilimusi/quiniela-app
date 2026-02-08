"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/captura", label: "Captura" },
  { href: "/resultados", label: "Resultados" },
  { href: "/cumplimiento", label: "Cumplimiento" },
  { href: "/marcador", label: "Marcador" },
];

export default function NavBar() {
  const pathname = usePathname();

  return (
    <div className="navWrap">
      <div className="navInner">
        <div className="brand">
          <div className="brandTitle">Quiniela</div>
          <div className="brandSubtitle">Super Bowl</div>
        </div>

        <div className="navLinks">
          {links.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`navLink ${active ? "navLinkActive" : ""}`}
              >
                {l.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
