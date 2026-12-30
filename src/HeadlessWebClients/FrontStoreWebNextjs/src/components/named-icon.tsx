import "server-only";

import { createElement, type SVGAttributes } from "react";
import iconImports from "lucide-react/dynamicIconImports";

type IconModule = { __iconData?: { node: [string, SVGAttributes<SVGElement> & { key?: string }][] } };

/**
 * A Lucide icon whose name is only known at run time (typed in the back office), drawn on the server. DynamicIcon of
 * lucide-react would send browsers the list of all its icons, 66 KB on every page.
 */
export async function NamedIcon({ name, className }: { name: string; className?: string }) {
  if (!Object.hasOwn(iconImports, name)) return null;
  const { __iconData } = (await iconImports[name as keyof typeof iconImports]()) as IconModule;
  if (!__iconData) return null;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {__iconData.node.map(([tag, { key, ...attributes }], i) => createElement(tag, { key: key ?? i, ...attributes }))}
    </svg>
  );
}
