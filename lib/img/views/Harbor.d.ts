/** @jsxImportSource react */
import React from 'react';
declare const tones: {
    sea: string[];
    dawn: string[];
    dusk: string[];
    night: string[];
    jade: string[];
};
declare const paths: {
    guide: string;
    panel: string;
    people: string;
    mute: string;
    check: string;
    mail: string;
    ban: string;
    rank: string;
    info: string;
    moon: string;
    rules: string;
    warn: string;
    time: string;
    word: string;
};
export declare const topics: Record<string, [keyof typeof paths, keyof typeof tones, string]>;
export declare function Icon({ name, size }: {
    name: keyof typeof paths;
    size?: number;
}): React.JSX.Element;
export declare function Harbor({ title, heading, subtitle, children }: {
    title: string;
    heading?: string;
    subtitle: string;
    children: React.ReactNode;
}): React.JSX.Element;
export {};
