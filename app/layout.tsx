import "./globals.css";
import NavBar from "./components/NavBar";

export const metadata = {
  title: "Festejo Bicho",
  description: "Quiniela y festejo bicho",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
        <NavBar />
        <div className="container">{children}</div>
      </body>
    </html>
  );
}
