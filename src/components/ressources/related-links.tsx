import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import type { ResourceLink } from "@/lib/article-links";

/** Liste de liens vers des articles ou guides (rendue côté serveur, lisible par les robots) */
export function RelatedLinks({ title, items, className = "" }: { title: string; items: ResourceLink[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={title} className={className}>
      <p className="kicker text-muted mb-4">{title}</p>
      <ul className="flex flex-col gap-3">
        {items.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="press group flex items-start justify-between gap-6 border border-line hover:border-ink transition-colors p-4"
            >
              <span className="space-y-1">
                <span className="block text-sm font-medium leading-snug group-hover:text-muted transition-colors">{l.title}</span>
                <span className="block text-xs text-muted leading-relaxed line-clamp-2">{l.desc}</span>
              </span>
              <ArrowRight size={14} className="text-muted shrink-0 mt-1 group-hover:translate-x-0.5 transition-transform duration-200" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Bloc « Pour bien choisir » placé sous une fiche produit */
export function ProductGuides({ items }: { items: ResourceLink[] }) {
  if (items.length === 0) return null;
  return (
    <section className="border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 py-12 md:py-16">
        <RelatedLinks title="Pour bien choisir" items={items} className="max-w-[760px]" />
      </div>
    </section>
  );
}
