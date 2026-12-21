import type { DataTableColumn } from "@krak-stack/registry/data-table/html";
import type { FolderOpen } from "@krak-stack/registry/lucide-effect";

export const resourceColumn = (
  id: string,
  headerName: string,
  icons: Iterable<readonly [string, typeof FolderOpen]>,
) => ({
  id,
  headerName,
  type: "reference",
  typeOptions: {
    appearance: "resource",
    imageVariant: "square",
    fallbackIcons: Object.fromEntries(icons),
  },
} satisfies DataTableColumn);
