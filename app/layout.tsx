import type { Metadata, Viewport } from 'next';
import { Manrope, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0d1014',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'FerroIDE — Android Rust & wgpu Studio',
  description:
    'Android-first Rust IDE with a live wgpu shader viewport, local cargo and naga compiler diagnostics, and interactive on-device debugging.',
  openGraph: {
    title: 'FerroIDE — Android Rust & wgpu Studio',
    description:
      'Android-first Rust IDE with a live wgpu shader viewport, local cargo and naga compiler diagnostics, and interactive on-device debugging.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FerroIDE — Android Rust & wgpu Studio',
    description:
      'Android-first Rust IDE with a live wgpu shader viewport, local cargo and naga compiler diagnostics, and interactive on-device debugging.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'FerroIDE',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="font-sans-body bg-[#0d1014] text-[#e6ebf1] antialiased selection:bg-[#e06c3a]/30 selection:text-[#f8fafc]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
