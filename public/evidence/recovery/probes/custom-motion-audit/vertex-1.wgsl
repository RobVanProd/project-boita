// Three.js r181 - Node System

// directives


// structs


// uniforms

struct renderStruct {
	cameraProjectionMatrix : mat4x4<f32>,
	cameraViewMatrix : mat4x4<f32>
};
@binding( 1 ) @group( 0 )
var<uniform> render : renderStruct;

struct objectStruct {
	nodeUniform9 : mat4x4<f32>
};
@binding( 1 ) @group( 1 )
var<uniform> object : objectStruct;

// varyings

struct VaryingsStruct {
	@location( 0 ) positionPrevious : vec3<f32>,
	@location( 1 ) positionLocal : vec3<f32>,
	@builtin( position ) Vertex : vec4<f32>
};
var<private> varyings : VaryingsStruct;

// codes


@vertex
fn main( @location( 0 ) position : vec3<f32>,
	@location( 1 ) previousPosition : vec3<f32> ) -> VaryingsStruct {

	// vars
	
	var modelViewMatrix : mat4x4<f32>;
	var nodeVar3 : vec4<f32>;
	var v_modelViewProjection : vec4<f32>;
	var v_positionView : vec3<f32>;


	// flow
	// code

	varyings.positionLocal = position;
	varyings.positionPrevious = position;
	varyings.positionPrevious = previousPosition;
	varyings.positionLocal = varyings.positionLocal;
	modelViewMatrix = ( render.cameraViewMatrix * object.nodeUniform9 );
	v_positionView = ( modelViewMatrix * vec4<f32>( varyings.positionLocal, 1.0 ) ).xyz;
	nodeVar3 = ( render.cameraProjectionMatrix * vec4<f32>( v_positionView, 1.0 ) );
	v_modelViewProjection = nodeVar3;

	// result

	varyings.Vertex = v_modelViewProjection;

	return varyings;

}
