import {
  BufferGeometry, Color, Float32BufferAttribute, Vector3,
} from 'three';

/** Original mesh construction; no billboards or extracted game assets. */
export class PlantGeometry {
  positions: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];
  bends: number[] = [];
  indices: number[] = [];
  private readonly tubeSeams: [number,number][] = [];
  constructor(public height: number, private barkRepeatMetres?: number, private smoothTubes = false) {}

  vertex(p: Vector3, color: Color, u = 0, v = 0): number {
    const i = this.positions.length / 3;
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(color.r, color.g, color.b);
    this.uvs.push(u, v);
    this.bends.push(Math.max(0, Math.min(1, p.y / this.height)));
    return i;
  }

  leaf(base: Vector3, tip: Vector3, width: number, color: Color, roll = 0): void {
    const direction = tip.clone().sub(base);
    let side = new Vector3(-direction.z, 0, direction.x).normalize();
    if (side.lengthSq() < .01) side.set(1, 0, 0);
    side.applyAxisAngle(direction.clone().normalize(), roll).multiplyScalar(width);
    const middle = base.clone().lerp(tip, .46);
    const crease = middle.clone().add(new Vector3(0, width * .19, 0));
    const a = this.vertex(base, color, .5, 0);
    const b = this.vertex(middle.clone().add(side), color, 0, .46);
    const c = this.vertex(crease, color, .5, .46);
    const d = this.vertex(middle.clone().sub(side), color, 1, .46);
    const e = this.vertex(tip, color, .5, 1);
    this.indices.push(a, b, c, b, e, c, e, d, c, d, a, c);
  }

  /** Narrow tapered blade: a curved lower ribbon and pointed tip, three triangles. */
  blade(base: Vector3, tip: Vector3, halfWidth: number, color: Color): void {
    const direction = tip.clone().sub(base);
    const side = new Vector3(-direction.z, 0, direction.x).normalize().multiplyScalar(halfWidth);
    const middle = base.clone().lerp(tip, .53);
    middle.y += direction.y * .12;
    const rootColor = color.clone().multiplyScalar(.77);
    const a = this.vertex(base.clone().addScaledVector(side, .43), rootColor, 0, 0);
    const b = this.vertex(base.clone().addScaledVector(side, -.43), rootColor, 1, 0);
    const c = this.vertex(middle.clone().add(side), color, 0, .53);
    const d = this.vertex(middle.clone().sub(side), color, 1, .53);
    const e = this.vertex(tip, color, .5, 1);
    this.indices.push(a, b, c, b, d, c, c, d, e);
  }

  /**
   * Curved palm pinna. The optional fold raises a central ridge while retaining
   * the original leaf boundary. The two ridge sides have separate normals, as a
   * real crease does; the zero-fold path retains the original four triangles.
   */
  pinna(base: Vector3, tip: Vector3, halfWidth: number, color: Color, roll: number, foldRadians = 0): void {
    if (!Number.isFinite(foldRadians) || foldRadians < 0 || foldRadians > Math.PI / 3) {
      throw new RangeError('Palm pinna fold must be between zero and sixty degrees.');
    }
    const direction = tip.clone().sub(base);
    const side = new Vector3(-direction.z, 0, direction.x).normalize()
      .applyAxisAngle(direction.clone().normalize(), roll).multiplyScalar(halfWidth);
    const first = base.clone().lerp(tip, .27), second = base.clone().lerp(tip, .67);
    first.y += direction.length() * .045; second.y += direction.length() * .052;
    const a = this.vertex(base, color, .5, 0);
    const b = this.vertex(first.clone().addScaledVector(side, .82), color, 0, .27);
    const c = this.vertex(first.clone().addScaledVector(side, -.82), color, 1, .27);
    const d = this.vertex(second.clone().add(side), color, 0, .67);
    const e = this.vertex(second.clone().sub(side), color, 1, .67);
    const f = this.vertex(tip, color, .5, 1);
    if (foldRadians === 0) {
      this.indices.push(a, b, c, b, d, c, c, d, e, d, f, e);
      return;
    }
    const ridgeDirection = side.clone().cross(direction).normalize();
    const ridgeHeight = halfWidth * Math.tan(foldRadians);
    const ridgeFirst = first.clone().addScaledVector(ridgeDirection, ridgeHeight * .82);
    const ridgeSecond = second.clone().addScaledVector(ridgeDirection, ridgeHeight);
    // Coincident positions keep the sheet closed; duplicated ridge vertices
    // prevent computeVertexNormals() from flattening the crease's two faces.
    const firstLeft = this.vertex(ridgeFirst, color, .5, .27);
    const secondLeft = this.vertex(ridgeSecond, color, .5, .67);
    const firstRight = this.vertex(ridgeFirst, color, .5, .27);
    const secondRight = this.vertex(ridgeSecond, color, .5, .67);
    this.indices.push(
      a, b, firstLeft, a, firstRight, c,
      b, d, firstLeft, d, secondLeft, firstLeft,
      firstRight, secondRight, c, c, secondRight, e,
      d, f, secondLeft, secondRight, f, e,
    );
  }

  /** A real 3D-oriented twig cluster, alpha cut from an original leaf atlas. */
  cluster(center: Vector3, width: number, height: number, azimuth: number, tilt: number, color: Color): void {
    const right = new Vector3(Math.cos(azimuth), 0, Math.sin(azimuth)).multiplyScalar(width * .5);
    const up = new Vector3(-Math.sin(azimuth) * Math.sin(tilt), Math.cos(tilt), Math.cos(azimuth) * Math.sin(tilt)).multiplyScalar(height * .5);
    const a = this.vertex(center.clone().sub(right).sub(up), color, 0, 0);
    const b = this.vertex(center.clone().add(right).sub(up), color, 1, 0);
    const c = this.vertex(center.clone().add(right).add(up), color, 1, 1);
    const d = this.vertex(center.clone().sub(right).add(up), color, 0, 1);
    this.indices.push(a, b, d, b, c, d);
  }

  tube(points: Vector3[], radii: number[], color: Color, sides = 7, ringRoughness = 0): void {
    const start = this.positions.length / 3;
    let length = 0;
    let previousNormal:Vector3|undefined;
    for (let k = 0; k < points.length; k++) {
      const p = points[k];
      if (this.barkRepeatMetres && k > 0) length += p.distanceTo(points[k - 1]);
      const v = this.barkRepeatMetres ? length / this.barkRepeatMetres : k / (points.length - 1) * this.height / 1.6;
      const tangent = (k === points.length - 1 ? p.clone().sub(points[k - 1]) : points[k + 1].clone().sub(p)).normalize();
      if(this.smoothTubes && k>0 && k<points.length-1)
        tangent.add(p.clone().sub(points[k-1]).normalize()).normalize();
      const axis = Math.abs(tangent.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
      const binormal = new Vector3().crossVectors(tangent, axis).normalize();
      const normal = new Vector3().crossVectors(binormal, tangent).normalize();
      if(this.smoothTubes){
        if(previousNormal){
          normal.copy(previousNormal).addScaledVector(tangent,-previousNormal.dot(tangent)).normalize();
          binormal.crossVectors(tangent,normal).normalize();
        }
        previousNormal=normal.clone();
        const first=start+k*(sides+1);
        this.tubeSeams.push([first,first+sides]);
      }
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const sector=this.smoothTubes ? j%sides : j;
        const radius = radii[k] * (1 + ringRoughness * Math.sin(k * 2.8 + sector * 5.1));
        const point = p.clone().addScaledVector(normal, Math.cos(a) * radius).addScaledVector(binormal, Math.sin(a) * radius);
        this.vertex(point, color, j / sides, v);
      }
    }
    for (let k = 0; k < points.length - 1; k++) {
      for (let j = 0; j < sides; j++) {
        const a = start + k * (sides + 1) + j;
        const b = a + sides + 1;
        this.indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('bend', new Float32BufferAttribute(this.bends, 1));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    if(this.tubeSeams.length){
      const normals=geometry.getAttribute('normal'), mean=new Vector3(), other=new Vector3();
      for(const [a,b] of this.tubeSeams){
        mean.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();
        normals.setXYZ(a,mean.x,mean.y,mean.z);normals.setXYZ(b,mean.x,mean.y,mean.z);
      }
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
