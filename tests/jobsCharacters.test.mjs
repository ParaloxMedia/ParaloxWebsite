import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { buildCareerWorld } from '../src/three/jobsCharacters.js';

test('both career scenes contain original characters and finite, bounded geometry',()=>{
  for(const variant of ['work','consult']){
    const scene=buildCareerWorld(variant);
    assert.equal(scene.people.length,2);
    assert.equal(scene.cards.length,3);
    assert.ok(scene.bot.isGroup);
    scene.root.updateMatrixWorld(true);
    let meshes=0;
    const geometries=new Set();
    scene.root.traverse(o=>{
      if(!o.isMesh)return;
      meshes++;geometries.add(o.geometry);
      assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
      assert.equal(o.material.map,null,'no photographic textures');
    });
    assert.ok(meshes>40);
    const bounds=new Box3().setFromObject(scene.root);
    assert.ok(bounds.min.y>-.2 && bounds.max.y<3.2);
    assert.ok(bounds.max.x-bounds.min.x<6);
    geometries.forEach(g=>g.dispose());scene.materials.forEach(m=>m.dispose());
  }
});
test('consultation pose differs from the workplace pose',()=>{
 const work=buildCareerWorld('work'),consult=buildCareerWorld('consult');
 assert.notEqual(work.people[0].person.rotation.y,consult.people[0].person.rotation.y);
 for(const scene of [work,consult]){scene.root.traverse(o=>o.geometry?.dispose());scene.materials.forEach(m=>m.dispose());}
});
