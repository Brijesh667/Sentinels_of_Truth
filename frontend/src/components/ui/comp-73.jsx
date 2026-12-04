import { forwardRef, useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Textarea with an inset label (StashUI `comp-73`), extended with the props the
 * claim form needs: controlled value, forwarded ref, custom label and a footer.
 */
const Component = forwardRef(function InsetLabelTextarea(
  {
    id: idProp,
    label = "",
    labelRight,
    className,
    labelClassName,
    textareaClassName,
    footer,
    ...textareaProps
  },
  ref
) {
  const generatedId = useId();
  const id = idProp || generatedId;

  return (
    <div
      className={cn(
        "relative rounded-2xl border border-line bg-surface text-fg shadow-xs transition-[color,box-shadow,border-color] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/15",
        className
      )}
    >
      {label || labelRight ? (
        <label
          className={cn(
            "flex items-center justify-between gap-3 px-4 pt-3.5 font-semibold text-[11px] uppercase tracking-[0.14em] text-fg-muted sm:px-5",
            labelClassName
          )}
          htmlFor={id}
        >
          <span>{label}</span>
          {labelRight ? <span className="shrink-0">{labelRight}</span> : null}
        </label>
      ) : null}
      <textarea
        ref={ref}
        id={id}
        className={cn(
          "flex min-h-[70px] w-full resize-none bg-transparent px-4 pb-3 pt-1.5 text-base leading-relaxed text-fg caret-[var(--accent)] placeholder:text-fg-muted/80 focus-visible:ring-0 sm:px-5 sm:text-lg",
          textareaClassName
        )}
        {...textareaProps}
      />
      {footer}
    </div>
  );
});

export default Component;
