import { icons } from '../reader/icons.mjs';

export default function Icon({ name, className = '' }) {
  const nodes = icons[name] || icons.comment;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`lucide reader-icon icon-${name} ${className}`}
    >
      {nodes.map(([tag, attrs], index) => {
        const Tag = tag;
        return <Tag key={index} {...attrs} />;
      })}
    </svg>
  );
}
