interface PageIntroProps {
  title: string;
  lead?: React.ReactNode;
  children?: React.ReactNode;
}

/** Opening block shared by every public page except the home page. */
export function PageIntro({ title, lead, children }: PageIntroProps) {
  return (
    <header className="page pt-12 pb-12 lg:pt-20 lg:pb-16">
      <h1 className="t-title max-w-[20ch] rise-in">{title}</h1>
      {lead ? (
        <div className="t-lead mt-6 rise-in" style={{ animationDelay: '80ms' }}>
          {lead}
        </div>
      ) : null}
      {children ? (
        <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
          {children}
        </div>
      ) : null}
    </header>
  );
}
