import React from 'react';
import { Composition, Still } from 'remotion';
import { EvalDemo, FPS, TOTAL } from './EvalDemo';
import { OldWay, SignOff, TitleCard } from './scenes';

export const Root: React.FC = () => (
  <>
    <Composition id="EvalDemo" component={EvalDemo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    {/* Storyboard stills of the drawn scenes, for approval before animating. */}
    <Still id="StillOldWay" component={() => <OldWay editAt={-200} runAt={-150} thinkAt={-100} weekAt={-60} silentAt={-40} askAt={-20} />} width={1920} height={1080} />
    <Still id="StillTitle" component={() => <TitleCard sub="Every agent change, measured." />} width={1920} height={1080} />
    <Still id="StillSignOff" component={() => <SignOff strikeAt={-60} numAt={-40} />} width={1920} height={1080} />
  </>
);
