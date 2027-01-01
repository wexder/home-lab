import { makeStyles } from '@material-ui/core/styles';
import { PointerEvent, useState } from 'react';
import { last, percent } from './monitoring';
import { Point } from './types';

const WIDTH = 160;
const HEIGHT = 32;
/** Half of the marker and its ring, so that nothing is cut off. */
const PAD = 5;

const useStyles = makeStyles(theme => ({
  root: { display: 'inline-flex', alignItems: 'center', gap: 12 },
  value: {
    minWidth: '3.2em',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  },
  plot: { position: 'relative', lineHeight: 0 },
  line: { fill: 'none', stroke: theme.palette.primary.main, strokeWidth: 2 },
  base: { stroke: theme.palette.divider, strokeWidth: 1 },
  marker: {
    fill: theme.palette.primary.main,
    stroke: theme.palette.background.paper,
    strokeWidth: 2,
  },
  tip: {
    position: 'absolute',
    bottom: '100%',
    transform: 'translateX(-50%)',
    padding: theme.spacing(0.5, 1),
    borderRadius: 6,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
    color: theme.palette.text.primary,
    fontSize: '0.75rem',
    lineHeight: 1.4,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    zIndex: 1,
  },
}));

/** The value of now, and the last 24 hours on a scale of 0 to 100 %. */
export const Sparkline = ({
  label,
  points,
}: {
  label: string;
  points: Point[];
}) => {
  const classes = useStyles();
  const [index, setIndex] = useState<number>();
  if (points.length < 2) return <>{percent(last(points))}</>;

  const start = points[0][0];
  const span = points[points.length - 1][0] - start;
  const x = (time: number) => PAD + ((time - start) / span) * (WIDTH - 2 * PAD);
  const y = (value: number) =>
    HEIGHT - PAD - (Math.min(value, 100) / 100) * (HEIGHT - 2 * PAD);

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = event.clientX - box.left;
    const distances = points.map(([time]) => Math.abs(x(time) - at));
    setIndex(distances.indexOf(Math.min(...distances)));
  };
  const shown = index === undefined ? undefined : points[index];
  const [time, value] = shown ?? points[points.length - 1];
  const values = points.map(p => p[1]);

  return (
    <span className={classes.root}>
      <span className={classes.value}>{percent(last(points))}</span>
      <span className={classes.plot}>
        <svg
          width={WIDTH}
          height={HEIGHT}
          role="img"
          aria-label={`${label}, last 24 hours: ${percent(
            Math.min(...values),
          )} to ${percent(Math.max(...values))}`}
          onPointerMove={onMove}
          onPointerLeave={() => setIndex(undefined)}
        >
          <rect width={WIDTH} height={HEIGHT} fill="transparent" />
          <line
            className={classes.base}
            x1={PAD}
            x2={WIDTH - PAD}
            y1={HEIGHT - PAD}
            y2={HEIGHT - PAD}
          />
          <polyline
            className={classes.line}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points.map(([t, v]) => `${x(t)},${y(v)}`).join(' ')}
          />
          <circle className={classes.marker} cx={x(time)} cy={y(value)} r={4} />
        </svg>
        {shown && (
          <span className={classes.tip} style={{ left: x(time) }}>
            {new Date(time * 1000).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
            : <strong>{percent(value, 1)}</strong>
          </span>
        )}
      </span>
    </span>
  );
};
