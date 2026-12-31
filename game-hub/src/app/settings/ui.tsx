// Pieces shared by the settings sections
export const inputStyle =
  "w-full bg-boulder-dark/70 border border-boulder-gold/40 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-boulder-gold";
export const hintStyle = "text-xs text-gray-400 mt-1";
export const buttonStyle =
  "bg-boulder-gold text-boulder-dark font-semibold px-4 py-2 rounded-md hover:bg-boulder-accent hover:shadow-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

interface SectionProps {
  title: string;
  danger?: boolean;
  children: React.ReactNode;
}

export const Section = ({ title, danger, children }: SectionProps) => (
  <section
    className={`bg-boulder-mid/50 border rounded-xl p-6 mb-8 shadow-md ${
      danger ? "border-red-500/50" : "border-boulder-gold/20"
    }`}
  >
    <h2
      className={`font-display text-2xl mb-4 ${danger ? "text-red-400" : "text-boulder-accent"}`}
    >
      {title}
    </h2>
    {children}
  </section>
);

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  hint?: string;
}

export const Field = ({ id, label, hint, ...input }: FieldProps) => (
  <div>
    <label htmlFor={id} className="block text-sm font-semibold text-gray-300 mb-1">
      {label}
    </label>
    <input
      id={id}
      aria-describedby={hint ? `${id}-hint` : undefined}
      className={inputStyle}
      {...input}
    />
    {hint && (
      <p id={`${id}-hint`} className={hintStyle}>
        {hint}
      </p>
    )}
  </div>
);
