"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer } from "@devdigest/ui";
import { DocumentPreview } from "@/components/project-document";
import { useContextFile } from "@/lib/hooks/context";

/** Read-only drawer for one document: rendered text, tokens, usage, and an Attach / Attached toggle. */
export function PreviewDrawer({
  repoId,
  path,
  attached,
  onToggle,
  onClose,
}: {
  repoId: string;
  path: string;
  attached: boolean;
  /** Absent for a document the owner only inherits: nothing to toggle. */
  onToggle?: (attach: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const file = useContextFile(repoId, path);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Drawer
      width={640}
      title={<span className="mono">{path}</span>}
      onClose={onClose}
      footer={
        onToggle && (
          <Button
            kind={attached ? "secondary" : "primary"}
            icon={attached ? "Check" : undefined}
            aria-pressed={attached}
            onClick={() => onToggle(!attached)}
          >
            {attached ? t("attachments.attached") : t("attachments.attach")}
          </Button>
        )
      }
    >
      <DocumentPreview document={file.data} isLoading={file.isLoading} isError={file.isError} />
    </Drawer>
  );
}
