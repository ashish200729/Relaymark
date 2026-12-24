// Lets only a few do something at the same time. The others wait in line.
export function createTurns(amount: number) {
  let free = amount;
  const line: (() => void)[] = [];
  return {
    async take(): Promise<void> {
      if (free > 0) free -= 1;
      else await new Promise<void>((resolve) => line.push(resolve));
    },
    waiting: () => line.length,
    // Goes straight to the next one in line.
    giveBack(): void {
      const next = line.shift();
      if (next) next();
      else free += 1;
    },
  };
}
