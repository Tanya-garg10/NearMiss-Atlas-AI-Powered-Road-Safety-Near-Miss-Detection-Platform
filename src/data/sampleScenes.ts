import type { SampleScene } from '../types/atlas';

export const HERO_INTERSECTION_IMAGE = '/src/assets/images/hero_intersection_1797691219384.jpg';

export const SAMPLE_SCENES: SampleScene[] = [
  {
    id: 'sample-crossing',
    title: 'Pedestrian Crossing & Approaching Motorcycle',
    scenario: 'Scenario 3 · High-Risk Interaction Test',
    description:
      'Dashcam-height Indian street view with two pedestrians on the crosswalk, an approaching motorcycle rider, a parked bicycle near the curb, and a sedan behind.',
    imageUrl: '/src/assets/images/sample_crossing_motorcycle_1797691220394.jpg',
    defaultZoneName: 'Primary Crosswalk Corridor',
  },
  {
    id: 'sample-crowded',
    title: 'Crowded Bus Stop & Mixed Two-Wheelers',
    scenario: 'Scenario 4 & 5 · Multi-User & Occlusion Test',
    description:
      'Elevated CCTV frame showing pedestrians crossing near a stopped bus, scooters moving through the middle lane, and cars sharing the outer carriageway.',
    imageUrl: '/src/assets/images/sample_crowded_road_1797691220282.jpg',
    defaultZoneName: 'Bus Stop Crossing Zone',
  },
  {
    id: 'sample-clear',
    title: 'Low-Density Arterial Road',
    scenario: 'Scenario 1 & 6 · Low-Risk Baseline Test',
    description:
      'Wide arterial road with a distant white car, a bus far ahead, and pedestrians standing safely on the paved sidewalk separated from traffic lanes.',
    imageUrl: '/src/assets/images/sample_clear_road_1797691221163.jpg',
    defaultZoneName: 'Sidewalk Separation Baseline',
  },
];
