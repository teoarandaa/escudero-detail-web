import type { Metadata } from 'next';
import Link from 'next/link';
import Anio from '@/components/Anio';
import { Marca } from '@/components/Cabecera';
import { CONFIG } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Aviso legal y privacidad',
  robots: { index: false },
};

const Pendiente = ({ children }: { children: React.ReactNode }) => <span className="pendiente">{children}</span>;

/*
 * PLANTILLA: completad los datos marcados como [PENDIENTE] y revisad el
 * texto con un asesor. No es asesoramiento legal.
 */
export default function Privacidad() {
  const email = CONFIG.negocio.email;
  const correo = <a href={`mailto:${email}`}>{email}</a>;
  return (
    <>
      <header className="header is-solid">
        <div className="container header__inner">
          <Marca />
          <Link className="btn btn--linea nav__cta" href="/">
            Volver a la web
          </Link>
        </div>
      </header>

      <main id="contenido" className="seccion" style={{ paddingTop: 'calc(var(--header-h) + 4rem)' }}>
        <div className="container legal">
          <span className="eyebrow">Legal</span>
          <h1 className="titulo">Aviso legal y privacidad</h1>

          <h2>Titular de la web</h2>
          <p>
            Titular: <Pendiente>[PENDIENTE: nombre o razón social]</Pendiente>
            <br />
            NIF: <Pendiente>[PENDIENTE]</Pendiente>
            <br />
            Domicilio: <Pendiente>[PENDIENTE]</Pendiente>
            <br />
            Correo: {correo}
          </p>

          <h2>Datos que recogemos</h2>
          <p>
            A través del formulario de reservas recogemos tu nombre, teléfono, correo electrónico, dirección o
            localidad del servicio, datos del vehículo y los comentarios que nos envíes.
          </p>
          <p>
            Cuando buscas las medidas de tu coche en la calculadora, el servidor lleva durante una hora un contador de
            búsquedas asociado a tu dirección IP, solo para evitar abusos. La marca, el modelo y el año se consultan en
            auto-data.net a través de Apify (apify.com) y no incluyen datos personales.
          </p>

          <h2>Para qué los usamos</h2>
          <p>
            Únicamente para gestionar tu solicitud de reserva: contactarte, confirmar la cita y darte el precio final.
            La base legal es tu consentimiento y la aplicación de medidas precontractuales a petición tuya.
          </p>

          <h2>Con quién los compartimos</h2>
          <p>
            Los datos del formulario nos llegan por correo electrónico a través de Resend (resend.com), el servicio
            que usamos para enviar los correos de la web y que trata los datos solo para entregarlos.{' '}
            <Pendiente>[PENDIENTE: revisar con vuestro asesor la transferencia internacional de datos (Resend está en EE. UU.)]</Pendiente>
            . No cedemos tus datos a terceros salvo obligación legal.
          </p>

          <h2>Cuánto tiempo los guardamos</h2>
          <p>El tiempo necesario para atender tu solicitud y cumplir las obligaciones legales que correspondan.</p>

          <h2>Tus derechos</h2>
          <p>
            Puedes acceder, rectificar o suprimir tus datos, oponerte a su tratamiento o pedir su limitación y
            portabilidad escribiendo a {correo}. También puedes reclamar ante la Agencia Española de Protección de Datos
            (aepd.es).
          </p>

          <h2>Precios</h2>
          <p>
            Los precios de la web y de la calculadora son orientativos. El precio final se confirma al ver el vehículo
            en persona.
          </p>
        </div>
      </main>

      <footer className="footer" style={{ paddingTop: '2rem' }}>
        <div className="container">
          <div className="footer__base">
            <span>
              © <Anio /> Escudero Detail
            </span>
            <Link href="/">Inicio</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
