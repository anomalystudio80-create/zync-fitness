// Metro/NativeWind handle CSS side-effect imports; TypeScript needs the shim.
declare module "*.css";
declare module "*.ttf" {
  const src: number;
  export default src;
}
declare module "*.png" {
  const src: number;
  export default src;
}
declare module "*.webp" {
  const src: number;
  export default src;
}
declare module "*.jpg" {
  const src: number;
  export default src;
}
