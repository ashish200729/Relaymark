import Image from "next/image";
import { cx } from "@/lib/cx";
import shore from "./eatons-neck.jpg";
import storm from "./passing-off-of-the-storm.jpg";

// Both by John Frederick Kensett, 1872. The Met, public domain. They set the
// mood and carry no information, so they have no alt text; the footer names them.
const paintings = { storm, shore };

interface PaintingProps {
  name: keyof typeof paintings;
  // How wide the painting is drawn. It is cropped, so this is more than its box.
  sizes: string;
  className?: string;
  preload?: boolean;
}

export function Painting({ name, sizes, className, preload = false }: PaintingProps) {
  return (
    <>
      <Image
        alt=""
        className={cx("object-cover", className)}
        fill
        placeholder="blur"
        preload={preload}
        sizes={sizes}
        src={paintings[name]}
      />
      {/* The shore is already dim, so it needs less shade. */}
      <span className={cx("absolute inset-0 bg-art-shade", name === "shore" && "opacity-75")} />
    </>
  );
}
