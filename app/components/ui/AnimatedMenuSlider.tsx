import { memo } from 'react';
import { classNames } from '~/utils/classNames';

export type AnimatedMenuOption<T> = {
  value: T;
  text: string;
  icon: string;
};

export type AnimatedMenuOptions<T> = {
  left: AnimatedMenuOption<T>;
  middle?: AnimatedMenuOption<T>;
  right: AnimatedMenuOption<T>;
};

interface AnimatedMenuSliderProps<T> {
  selected: T;
  options: AnimatedMenuOptions<T>;
  setSelected?: (selected: T) => void;
}

export function AnimatedMenuSlider<T>({ selected, options, setSelected }: AnimatedMenuSliderProps<T>) {
  const hasMiddle = !!options.middle;
  const isLeftSelected = selected === options.left.value;
  const isMiddleSelected = hasMiddle && options.middle ? selected === options.middle.value : false;
  const isRightSelected = selected === options.right.value;

  return (
    <div className="flex items-center gap-1">
      <AnimatedMenuButton
        selected={isLeftSelected}
        setSelected={() => setSelected?.(options.left.value)}
        icon={options.left.icon}
      >
        {options.left.text}
      </AnimatedMenuButton>

      {options.middle && (
        <AnimatedMenuButton
          selected={isMiddleSelected}
          setSelected={() => setSelected?.(options.middle!.value)}
          icon={options.middle.icon}
        >
          {options.middle.text}
        </AnimatedMenuButton>
      )}

      <AnimatedMenuButton
        selected={isRightSelected}
        setSelected={() => setSelected?.(options.right.value)}
        icon={options.right.icon}
      >
        {options.right.text}
      </AnimatedMenuButton>
    </div>
  );
}

interface AnimatedMenuButtonProps {
  selected: boolean;
  children: string;
  setSelected: () => void;
  icon: string;
}

const AnimatedMenuButton = memo(({ selected, children, setSelected, icon }: AnimatedMenuButtonProps) => {
  return (
    <button
      onClick={setSelected}
      className={classNames(
        'group inline-flex items-center justify-center whitespace-nowrap text-sm font-medium',
        'transition-all duration-[300ms] ease-in-out',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        'h-7 py-1 rounded-lg shadow-none overflow-hidden',
        'text-white',
        {
          // Selected state - expanded with thin blue border
          'w-[90px] px-0 border-[0.65px] border-accent-500 bg-accent-500/10 hover:border-accent-500 hover:bg-accent-500/15':
            selected,
          // Default state - icon only with hover
          'w-7 px-1 border-[0.65px] border-white/22 bg-transparent hover:bg-white/5 hover:border-white/36 hover:w-[90px]':
            !selected,
        },
      )}
    >
      <div
        className="flex h-full w-fit items-center justify-center transition-all duration-[300ms] ease-in-out"
        style={{ minWidth: '18px', width: selected ? '90px' : '18px' }}
      >
        <div className="flex h-full w-fit items-center justify-start">
          {/* Icon */}
          <div className="flex h-full w-[18px] items-center justify-center shrink-0 text-white">
            <span className={classNames(icon, 'h-4 w-4 transition-transform duration-[300ms] ease-in-out')} />
          </div>
          {/* Text - visible when selected, slides in on hover */}
          <span
            className={classNames(
              'whitespace-nowrap text-sm font-medium text-white',
              'transition-all duration-[300ms] ease-in-out',
              selected
                ? 'opacity-100 pl-1 pr-0.5'
                : 'opacity-0 w-0 overflow-hidden group-hover:opacity-100 group-hover:pl-1 group-hover:pr-0.5 group-hover:w-auto',
            )}
          >
            {children}
          </span>
        </div>
      </div>
    </button>
  );
});

AnimatedMenuButton.displayName = 'AnimatedMenuButton';
