"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { IconButton } from "./button";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  // Put the safest action first. It receives focus when the body has no fields.
  footer?: ReactNode;
}

const surface = "fixed m-0 flex-col bg-card text-foreground shadow-float open:flex";

const motion =
  "transition-[opacity,translate,scale,display,overlay] transition-discrete backdrop:bg-overlay backdrop:opacity-0 backdrop:transition-[opacity,display,overlay] backdrop:duration-200 backdrop:transition-discrete open:backdrop:opacity-100 starting:open:backdrop:opacity-0";

const shapes = {
  // A centred box, or a sheet that rises from the bottom on phones.
  center:
    "inset-x-0 top-auto bottom-0 max-h-[85dvh] w-full max-w-none rounded-t-2xl opacity-0 duration-200 ease-out max-sm:translate-y-6 sm:inset-0 sm:m-auto sm:h-fit sm:max-w-md sm:scale-[0.96] sm:rounded-2xl open:translate-y-0 open:scale-100 open:opacity-100 starting:open:opacity-0 max-sm:starting:open:translate-y-6 sm:starting:open:scale-[0.96]",
  // A full-height panel, so the list behind it stays in view on wide screens.
  side: "inset-y-0 right-0 left-auto h-dvh max-h-none w-full max-w-none translate-x-full duration-300 ease-drawer sm:max-w-lg open:translate-x-0 starting:open:translate-x-full",
};

// Opens and closes the browser's own dialog to match `open`.
export function useModal(open: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  return dialog;
}

function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  shape,
}: DialogProps & { shape: keyof typeof shapes }) {
  const dialog = useModal(open);
  const titleId = useId();
  const descriptionId = useId();

  // The close button comes last in the markup so that opening the dialog
  // focuses its content first.
  return (
    <dialog
      aria-describedby={description ? descriptionId : undefined}
      aria-labelledby={titleId}
      className={cx(surface, motion, shapes[shape])}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onClose={onClose}
      ref={dialog}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <header className={cx("py-5 pr-16 pl-5 sm:pl-6", shape === "side" && "border-b")}>
          <h2 className="text-lg/6 font-medium tracking-tight wrap-anywhere" id={titleId}>
            {title}
          </h2>
          {description && (
            <p className="mt-1.5 text-sm text-soft-foreground" id={descriptionId}>
              {description}
            </p>
          )}
        </header>
        {children && (
          <div className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6", shape === "side" ? "py-5" : "pt-1 pb-6")}>
            {children}
          </div>
        )}
        {footer && (
          <footer
            className={cx(
              "flex flex-col gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6",
              shape === "side" && "border-t pt-4",
            )}
          >
            {footer}
          </footer>
        )}
      </div>
      <div className="absolute top-3.5 right-3.5">
        <IconButton icon="close" label="Close" onClick={onClose} />
      </div>
    </dialog>
  );
}

export const Dialog = (props: DialogProps) => <Modal {...props} shape="center" />;
export const SidePanel = (props: DialogProps) => <Modal {...props} shape="side" />;

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}

// Navigation for narrow screens. It slides in from the left.
export function Drawer({ open, onClose, label, children }: DrawerProps) {
  const dialog = useModal(open);
  return (
    <dialog
      aria-label={label}
      className={cx(
        surface,
        motion,
        "inset-y-0 right-auto left-0 h-dvh max-h-none w-72 max-w-[85vw] -translate-x-full bg-background! duration-300 ease-drawer open:translate-x-0 starting:open:-translate-x-full",
      )}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onClose={onClose}
      ref={dialog}
    >
      {children}
    </dialog>
  );
}
