import React from 'react';
import { Composition, Still } from 'remotion';
import { TrafficDemo, TOTAL } from './TrafficDemo';
import { ConceptA } from './Concepts';

export const Root: React.FC = () => (
  <>
    <Composition id="TrafficDemo" component={TrafficDemo} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
    {[1, 2, 3, 4, 5].map((b) => <Still key={b} id={`Concept${b}`} component={ConceptA} defaultProps={{ beat: b }} width={1920} height={1080} />)}
  </>
);
