/* Section — section wrapper with heading hierarchy (kicker, h2, description). */

import React from 'react';

interface SectionProps {
  kicker?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
}

export function Section({ kicker, title, description, children, className, id }: SectionProps) {
  return (
    <section id={id} className={`section ${className ?? ''}`}>
      <div className="container">
        {kicker || title || description ? (
          <div className="section-head">
            {kicker && <span className="kicker" aria-hidden="true">{kicker}</span>}
            <h2 id={id ? `${id}-heading` : undefined}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
        ) : null}
        <div className="section-body">{children}</div>
      </div>
    </section>
  );
}
