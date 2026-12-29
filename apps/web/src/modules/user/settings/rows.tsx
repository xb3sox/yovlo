import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

/** Settings that belong together: a short title, one card, one line each. */
export const SettingsGroup = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className="grid gap-2">
    <h2 className="text-muted-foreground px-1 text-sm font-medium">{title}</h2>
    <div className="bg-card divide-y overflow-hidden rounded-xl border">
      {children}
    </div>
  </section>
);

const rowClass = "flex min-h-16 items-center gap-4 px-4 py-3 sm:px-5";

/** One setting that is used right on its line. */
export const SettingsRow = ({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  /** The field this line names. */
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) => {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className={cn(rowClass, "justify-between", className)}>
      <Label htmlFor={htmlFor} className="shrink-0 text-sm font-medium">
        {label}
      </Label>
      {children}
    </div>
  );
};

/** One setting that opens: its name, how it is set now, and the rest inside. */
export const SettingsDetails = ({
  title,
  value,
  description,
  isDanger = false,
  children,
}: {
  title: string;
  value?: string;
  description?: string;
  isDanger?: boolean;
  children: React.ReactNode;
}) => (
  <details className="group/row">
    <summary
      className={cn(
        rowClass,
        "hover:bg-muted/50 focus-visible:ring-ring cursor-pointer list-none text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden",
        isDanger && "text-destructive",
      )}
    >
      <span className="me-auto">{title}</span>
      {value ? (
        <span className="text-muted-foreground font-normal">{value}</span>
      ) : null}
      <Icons.ChevronDown
        aria-hidden
        className="text-muted-foreground size-4 shrink-0 transition-transform group-open/row:rotate-180 motion-reduce:transition-none"
      />
    </summary>
    <div className="grid gap-4 px-4 pt-1 pb-5 sm:px-5">
      {description ? (
        <p className="text-muted-foreground text-sm">{description}</p>
      ) : null}
      {children}
    </div>
  </details>
);
