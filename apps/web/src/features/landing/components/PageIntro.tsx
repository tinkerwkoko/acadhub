interface PageIntroProps {
  title: string;
  lead?: React.ReactNode;
  children?: React.ReactNode;
  image?: { src: string; width: number; height: number; alt: string };
}

/** Opening block shared by every public page except the home page. */
export function PageIntro({ title, lead, children, image }: PageIntroProps) {
  return (
    <header className="bg-oat overflow-hidden">
      <div className="page grid lg:grid-cols-[minmax(0,1fr)_auto] items-end gap-x-12">
        <div className={`pt-12 lg:pt-20 ${image ? 'pb-10 lg:pb-32' : 'pb-24 lg:pb-32'}`}>
          <h1 className="t-title max-w-[18ch] rise-in">{title}</h1>
          {lead ? (
            <div className="mt-5 max-w-[56ch] text-lg leading-7 text-slateWarm rise-in" style={{ animationDelay: '80ms' }}>
              {lead}
            </div>
          ) : null}
          {children ? (
            <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
              {children}
            </div>
          ) : null}
        </div>
        {/* The next section overlaps this one by 48px, so the drawing stands on its edge. */}
        {image ? <img {...image} className="illus-blend mx-auto mb-10 h-auto w-full max-w-[260px] lg:max-w-[380px]" /> : null}
      </div>
    </header>
  );
}
