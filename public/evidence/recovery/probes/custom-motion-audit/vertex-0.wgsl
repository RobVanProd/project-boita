// Three.js r181 - Node System

// directives


// structs


// uniforms

struct objectStruct {
	nodeUniform0 : f32,
	nodeUniform1 : f32,
	nodeUniform2 : f32,
	nodeUniform3 : f32,
	nodeUniform13 : mat4x4<f32>
};
@binding( 1 ) @group( 1 )
var<uniform> object : objectStruct;

struct renderStruct {
	cameraProjectionMatrix : mat4x4<f32>,
	cameraViewMatrix : mat4x4<f32>
};
@binding( 1 ) @group( 0 )
var<uniform> render : renderStruct;

// varyings

struct VaryingsStruct {
	@location( 0 ) positionLocal : vec3<f32>,
	@location( 1 ) positionPrevious : vec3<f32>,
	@builtin( position ) Vertex : vec4<f32>
};
var<private> varyings : VaryingsStruct;

// codes


@vertex
fn main( @location( 0 ) position : vec3<f32> ) -> VaryingsStruct {

	// vars
	
	var nodeVar0 : f32;
	var modelViewMatrix : mat4x4<f32>;
	var nodeVar4 : vec4<f32>;
	var v_modelViewProjection : vec4<f32>;
	var v_positionView : vec3<f32>;


	// flow
	// code

	varyings.positionLocal = position;
	varyings.positionPrevious = position;
	nodeVar0 = smoothstep( 0.0, 13.0, ( varyings.positionLocal.x - ( ( ( sin( ( varyings.positionLocal.z / 101.0 ) ) * 10.0 ) + ( sin( ( varyings.positionLocal.z / 29.0 ) ) * 2.4 ) ) + 15.0 ) ) );
	varyings.positionPrevious = vec3<f32>( varyings.positionLocal.x, ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( 0.0 + ( sin( ( ( ( ( varyings.positionLocal.x * 0.24009989956139371 ) + ( varyings.positionLocal.z * -0.13747203793611337 ) ) - ( object.nodeUniform0 * 1.6474637628782596 ) ) + 1.743 ) ) * 0.07353388720140754 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.33914899955078515 ) + ( varyings.positionLocal.z * -0.04433943060516547 ) ) - ( object.nodeUniform0 * 1.8317654349800885 ) ) + 5.341 ) ) * 0.07206320945737939 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.3783692803407221 ) + ( varyings.positionLocal.z * 0.09259328269342654 ) ) - ( object.nodeUniform0 * 1.9548221626919169 ) ) + 0.429 ) ) * 0.06470982073723863 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.31652475485058196 ) + ( varyings.positionLocal.z * -0.3259060918550734 ) ) - ( object.nodeUniform0 * 2.111122079047416 ) ) + 3.778 ) ) * 0.060297787505154174 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4281887363470215 ) + ( varyings.positionLocal.z * 0.34625969235493975 ) ) - ( object.nodeUniform0 * 2.324243449581234 ) ) + 2.691 ) ) * 0.054415076529041574 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.6043590104387712 ) + ( varyings.positionLocal.z * -0.227482454944707 ) ) - ( object.nodeUniform0 * 2.516911920991671 ) ) + 6.079 ) ) * 0.046326348936886745 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4473467125035865 ) + ( varyings.positionLocal.z * 0.6255618541401052 ) ) - ( object.nodeUniform0 * 2.7467138007062952 ) ) + 4.283 ) ) * 0.03750228247271784 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4365715631625198 ) + ( varyings.positionLocal.z * -0.7976285557032132 ) ) - ( object.nodeUniform0 * 2.9866574461981386 ) ) + 0.973 ) ) * 0.032354910368619316 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.0511268452601297 ) + ( varyings.positionLocal.z * 0.20215254413058278 ) ) - ( object.nodeUniform0 * 3.2404504667037317 ) ) + 5.876 ) ) * 0.026472199392506713 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.9665168756082574 ) + ( varyings.positionLocal.z * -0.8307489600012135 ) ) - ( object.nodeUniform0 * 3.5359081754822967 ) ) + 2.049 ) ) * 0.021324827288408184 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.5134664000424877 ) + ( varyings.positionLocal.z * 1.447880633857832 ) ) - ( object.nodeUniform0 * 3.8820648307920242 ) ) + 4.787 ) ) * 0.016912794056323732 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.8314660967946044 ) + ( varyings.positionLocal.z * -0.03663420662703561 ) ) - ( object.nodeUniform0 * 4.239136273467017 ) ) + 0.237 ) ) * 0.013236099696253356 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.3695277006830753 ) + ( varyings.positionLocal.z * -2.1424786382102363 ) ) - ( object.nodeUniform0 * 4.618229557243986 ) ) + 3.467 ) ) * 0.010294744208197057 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 2.3713745180369323 ) + ( varyings.positionLocal.z * 1.030673363331874 ) ) - ( object.nodeUniform0 * 5.036412591880348 ) ) + 1.381 ) ) * 0.008088727592154829 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.8503949229754746 ) + ( varyings.positionLocal.z * -2.481146125370994 ) ) - ( object.nodeUniform0 * 5.510314907160456 ) ) + 5.023 ) ) * 0.006250380412119641 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * -0.36391414383915993 ) + ( varyings.positionLocal.z * 3.656311744413081 ) ) - ( object.nodeUniform0 * 6.00380229732781 ) ) + 2.917 ) ) * 0.00477970266809149 ) ) * nodeVar0 ) * ( ( clamp( object.nodeUniform1, 0.0, 2.0 ) * 0.65 ) + 0.35 ) ), varyings.positionLocal.z );
	varyings.positionLocal = vec3<f32>( varyings.positionLocal.x, ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( ( 0.0 + ( sin( ( ( ( ( varyings.positionLocal.x * 0.24009989956139371 ) + ( varyings.positionLocal.z * -0.13747203793611337 ) ) - ( object.nodeUniform2 * 1.6474637628782596 ) ) + 1.743 ) ) * 0.07353388720140754 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.33914899955078515 ) + ( varyings.positionLocal.z * -0.04433943060516547 ) ) - ( object.nodeUniform2 * 1.8317654349800885 ) ) + 5.341 ) ) * 0.07206320945737939 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.3783692803407221 ) + ( varyings.positionLocal.z * 0.09259328269342654 ) ) - ( object.nodeUniform2 * 1.9548221626919169 ) ) + 0.429 ) ) * 0.06470982073723863 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.31652475485058196 ) + ( varyings.positionLocal.z * -0.3259060918550734 ) ) - ( object.nodeUniform2 * 2.111122079047416 ) ) + 3.778 ) ) * 0.060297787505154174 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4281887363470215 ) + ( varyings.positionLocal.z * 0.34625969235493975 ) ) - ( object.nodeUniform2 * 2.324243449581234 ) ) + 2.691 ) ) * 0.054415076529041574 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.6043590104387712 ) + ( varyings.positionLocal.z * -0.227482454944707 ) ) - ( object.nodeUniform2 * 2.516911920991671 ) ) + 6.079 ) ) * 0.046326348936886745 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4473467125035865 ) + ( varyings.positionLocal.z * 0.6255618541401052 ) ) - ( object.nodeUniform2 * 2.7467138007062952 ) ) + 4.283 ) ) * 0.03750228247271784 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.4365715631625198 ) + ( varyings.positionLocal.z * -0.7976285557032132 ) ) - ( object.nodeUniform2 * 2.9866574461981386 ) ) + 0.973 ) ) * 0.032354910368619316 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.0511268452601297 ) + ( varyings.positionLocal.z * 0.20215254413058278 ) ) - ( object.nodeUniform2 * 3.2404504667037317 ) ) + 5.876 ) ) * 0.026472199392506713 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.9665168756082574 ) + ( varyings.positionLocal.z * -0.8307489600012135 ) ) - ( object.nodeUniform2 * 3.5359081754822967 ) ) + 2.049 ) ) * 0.021324827288408184 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.5134664000424877 ) + ( varyings.positionLocal.z * 1.447880633857832 ) ) - ( object.nodeUniform2 * 3.8820648307920242 ) ) + 4.787 ) ) * 0.016912794056323732 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.8314660967946044 ) + ( varyings.positionLocal.z * -0.03663420662703561 ) ) - ( object.nodeUniform2 * 4.239136273467017 ) ) + 0.237 ) ) * 0.013236099696253356 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 0.3695277006830753 ) + ( varyings.positionLocal.z * -2.1424786382102363 ) ) - ( object.nodeUniform2 * 4.618229557243986 ) ) + 3.467 ) ) * 0.010294744208197057 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 2.3713745180369323 ) + ( varyings.positionLocal.z * 1.030673363331874 ) ) - ( object.nodeUniform2 * 5.036412591880348 ) ) + 1.381 ) ) * 0.008088727592154829 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * 1.8503949229754746 ) + ( varyings.positionLocal.z * -2.481146125370994 ) ) - ( object.nodeUniform2 * 5.510314907160456 ) ) + 5.023 ) ) * 0.006250380412119641 ) ) + ( sin( ( ( ( ( varyings.positionLocal.x * -0.36391414383915993 ) + ( varyings.positionLocal.z * 3.656311744413081 ) ) - ( object.nodeUniform2 * 6.00380229732781 ) ) + 2.917 ) ) * 0.00477970266809149 ) ) * nodeVar0 ) * ( ( clamp( object.nodeUniform3, 0.0, 2.0 ) * 0.65 ) + 0.35 ) ), varyings.positionLocal.z );
	modelViewMatrix = ( render.cameraViewMatrix * object.nodeUniform13 );
	v_positionView = ( modelViewMatrix * vec4<f32>( varyings.positionLocal, 1.0 ) ).xyz;
	nodeVar4 = ( render.cameraProjectionMatrix * vec4<f32>( v_positionView, 1.0 ) );
	v_modelViewProjection = nodeVar4;

	// result

	varyings.Vertex = v_modelViewProjection;

	return varyings;

}
