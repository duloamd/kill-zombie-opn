import { RARITY_META } from "../config/contracts";

export default function ZombieCard({
  tokenId,
  rarity,
  footer,
  selected,
  onClick,
}: {
  tokenId?: bigint;
  rarity: number;
  footer?: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
}) {
  const meta = RARITY_META[rarity];
  return (
    <div
      className={`zcard ${selected ? "selected" : ""} ${onClick ? "clickable" : ""}`}
      style={{ borderColor: meta.color }}
      onClick={onClick}
    >
      <div className="zcard-rarity" style={{ background: meta.color }}>
        {meta.name}
      </div>
      <img
        className="zcard-img"
        src={`/zombies/${meta.name}.svg`}
        alt={`${meta.name} zombie`}
        onError={(e) => {
          (e.target as HTMLImageElement).src = "/zombies/placeholder.svg";
        }}
      />
      <div className="zcard-body">
        {tokenId !== undefined && <div className="zcard-id">#{tokenId.toString()}</div>}
        <div className="zcard-reward" style={{ color: meta.color }}>
          {meta.reward} GBZ / farm
        </div>
        {footer}
      </div>
    </div>
  );
}
