"use client";
import Link from "next/link";
import { Slot } from "@radix-ui/react-slot";
import * as Dialog from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { X } from "lucide-react";
import { useRef } from "react";
const variants = cva("btn", {
  variants: {
    variant: {
      default: "primary",
      outline: "outlineBtn",
      ghost: "ghost",
      danger: "danger",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Button({
  asChild,
  variant,
  className,
  type,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      type={asChild ? undefined : type || "button"}
      className={twMerge(variants({ variant }), className)}
      {...props}
    />
  );
}
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="logo">
      <img src="/icon.svg" width="34" height="41" alt="" />
      <span>
        Paani <b>Alert</b>
      </span>
    </Link>
  );
}
export function Modal({
  title,
  children,
  close,
  drawer = false,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
  drawer?: boolean;
  wide?: boolean;
}) {
  const prior = useRef(
    typeof document === "undefined" ? null : document.activeElement,
  );
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          aria-describedby={undefined}
          className={"modal " + (drawer ? "drawer" : wide ? "wide" : "")}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (prior.current instanceof HTMLElement) prior.current.focus();
          }}
        >
          <div className="modalTitle spread">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="iconBtn" aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function errorText(e: unknown) {
  return e instanceof Error ? e.message : "Unable to load. Try again.";
}
