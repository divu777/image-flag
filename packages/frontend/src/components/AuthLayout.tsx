export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="auth-page__backdrop" />
      <div className="auth-page__blob auth-page__blob--one" />
      <div className="auth-page__blob auth-page__blob--two" />
      <div className="auth-page__content">
        <div className="auth-page__brand">
          <div className="auth-page__brand-mark">M</div>
          <div className="auth-page__brand-title">{title}</div>
          <p className="auth-page__brand-subtitle">{subtitle}</p>
        </div>
        <div className="card">{children}</div>
      </div>
    </div>
  );
}
