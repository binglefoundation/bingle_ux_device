import React from 'react';
import { Svg, Path, Circle, Rect } from 'react-native-svg';
import { ACCENT_COLOR } from '../theme';

export interface IconProps {
  size?: number;
  color?: string;
}

export const AttachmentIcon = ({
  size = 24,
  color = ACCENT_COLOR,
}: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 5V19M5 12H19"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const AvatarPlaceholder = ({ size = 50 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 50 50" fill="none">
    <Circle cx="25" cy="25" r="25" fill="#E5E5EA" />
    <Circle cx="25" cy="20" r="8" fill="#8E8E93" />
    <Path
      d="M10 42C10 34.268 16.268 28 24 28H26C33.732 28 40 34.268 40 42V45H10V42Z"
      fill="#8E8E93"
    />
  </Svg>
);

export const BackIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 19L8 12L15 5"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const CameraIcon = ({ size = 24, color = '#8E8E93' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 19H20C21.1 19 22 18.1 22 17V7C22 5.9 21.1 5 20 5H17L15.17 3H8.83L7 5H4C2.9 5 2 5.9 2 7V17C2 18.1 2.9 19 4 19Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth="2" />
  </Svg>
);

export const ComposeIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="2"
      stroke={color}
      strokeWidth="2"
    />
    <Path
      d="M7 11L11 7M11 7L17 13M11 7L13 9M17 13L13 17M17 13L15 11M13 17L7 11"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const MenuIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 7H20M4 12H20M4 17H20"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const InfoIcon = ({
  size = 24,
  color = ACCENT_COLOR,
  fill = 'none',
}: IconProps & { fill?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="10" fill={fill} stroke={color} strokeWidth="2" />
    <Path
      d="M12 16V12M12 8H12.01"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const SendIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="11" fill={color} />
    <Path
      d="M7 12H17M17 12L13 8M17 12L13 16"
      stroke="white"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ZapIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M13 2L3 14H12L11 22L21 10H12L13 2Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ShieldIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const WifiOffIcon = ({ size = 24, color = '#8E8E93' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M1 1l22 22M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39M10.71 5.05A16 16 0 0122.58 9M1.42 9a15.91 15.91 0 014.7-2.88M8.53 16.11a6 6 0 016.95 0M12 20h.01"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const HelpCircleIcon = ({ size = 24, color = '#8E8E93' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2" />
    <Path
      d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3M12 17h.01"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ClockIcon = ({ size = 24, color = '#8E8E93' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2" />
    <Path
      d="M12 7V12L15 15"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const AlertIcon = ({ size = 24, color = '#FF3B30' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 9V13M12 17H12.01"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BingleIcon = ({ size = 24, color = ACCENT_COLOR }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    {/* Stylized 'B' using vintage telephone ringer gongs and clappers */}
    <Path d="M6 4V20" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
    <Circle cx="13" cy="8" r="4.5" stroke={color} strokeWidth="2" />
    <Circle cx="13" cy="16" r="4.5" stroke={color} strokeWidth="2" />
    {/* Clappers/Strikers */}
    <Path d="M6 8H10" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Path d="M6 16H10" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Circle cx="10" cy="8" r="1.5" fill={color} />
    <Circle cx="10" cy="16" r="1.5" fill={color} />
  </Svg>
);
